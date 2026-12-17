const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const { MongoClient } = require('mongodb');
const { createClient } = require('redis');
const { nextAlertState } = require('./alerts');

const MONGO = process.env.MONGO_URL || 'mongodb://localhost:27017';
const ML = process.env.ML_URL || 'http://localhost:8000';

const app = express();
app.use(cors(), express.json({ limit: '2mb' }));
const server = http.createServer(app);
const io = new Server(server, { path: '/realtime', cors: { origin: '*' } });
const redis = createClient({ url: process.env.REDIS_URL });
let db;

const history = (id, limit = 200) =>
  db.collection('readings').find({ device_id: id }, { projection: { _id: 0 } })
    .sort({ timestamp: -1 }).limit(limit).toArray();

async function predict(ids, explain = false) {
  const devices = await Promise.all(ids.map(async (id) => ({ device_id: id, readings: await history(id) })));
  const res = await fetch(`${ML}/predict/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ devices, explain }),
  });
  if (!res.ok) throw new Error(`ML service returned ${res.status}`);
  return res.json();
}

async function forecast(ids) {
  for (const f of await predict(ids)) {
    const prev = await redis.get(`alert:${f.device_id}`);
    const state = nextAlertState(prev === '1', f.risk, f.threshold);
    await redis.set(`alert:${f.device_id}`, state.active ? '1' : '0');
    const doc = { ...f, alert: state.active, createdAt: new Date() };
    await redis.set(`forecast:${f.device_id}`, JSON.stringify(doc));
    await db.collection('forecasts').insertOne({ ...doc });
    if (state.raise) {
      const severity = f.risk >= 0.85 ? 'high' : 'medium';
      await db.collection('alerts').insertOne({ device_id: f.device_id, risk: f.risk, severity, shap: f.shap, createdAt: new Date() });
      io.emit('alert');
    }
    io.emit('forecast', doc);
  }
}

// one forecast run at a time; devices that arrive meanwhile are queued
const pending = new Set();
let busy = false;
async function drain() {
  if (busy) return;
  busy = true;
  while (pending.size) {
    const ids = [...pending];
    pending.clear();
    await forecast(ids).catch((e) => console.error('forecast failed:', e.message));
  }
  busy = false;
}

const route = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: 'Server error' });
});

app.post('/api/sensors/ingest', route(async (req, res) => {
  const fields = ['device_id', 'vibration', 'temperature', 'pressure'];
  const valid = Array.isArray(req.body) && req.body.length > 0 && req.body.every(
    (r) => r && fields.every((k) => Number.isFinite(r[k])) && !Number.isNaN(Date.parse(r.timestamp)));
  if (!valid) return res.status(400).json({ error: 'Body must be a non-empty array of readings' });
  const docs = req.body.map((r) => ({
    device_id: r.device_id, timestamp: new Date(r.timestamp),
    vibration: r.vibration, temperature: r.temperature, pressure: r.pressure,
  }));
  res.status(202).json({ accepted: docs.length });
  await db.collection('readings').insertMany(docs);
  docs.forEach((d) => pending.add(d.device_id));
  io.emit('readings', docs.map(({ _id, ...d }) => d));
  drain();
}));

app.get('/api/devices', route(async (req, res) => {
  const keys = await redis.keys('forecast:*');
  const values = keys.length ? await redis.mGet(keys) : [];
  res.json(values.map((v) => JSON.parse(v)).sort((a, b) => a.device_id - b.device_id));
}));

app.get('/api/readings/:id', route(async (req, res) => {
  res.json((await history(Number(req.params.id))).reverse());
}));

app.get('/api/predict/:id', route(async (req, res) => {
  if (req.query.horizon && req.query.horizon !== '24h') return res.status(400).json({ error: 'Only 24h is supported' });
  const [f] = await predict([Number(req.params.id)], true);
  return f ? res.json(f) : res.status(404).json({ error: 'Less than 24h of data for this device' });
}));

app.get('/api/alerts', route(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const q = { createdAt: { $gte: new Date(Date.now() - 864e5) } };
  if (req.query.severity) q.severity = String(req.query.severity);
  const items = await db.collection('alerts').find(q).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).toArray();
  res.json({ page, items });
}));

(async () => {
  await redis.connect();
  db = (await MongoClient.connect(MONGO)).db('iotguard');
  if (!(await db.listCollections({ name: 'readings' }).hasNext())) {
    await db.createCollection('readings', { timeseries: { timeField: 'timestamp', metaField: 'device_id', granularity: 'minutes' } });
  }
  await db.collection('readings').createIndex({ device_id: 1, timestamp: -1 });
  for (const name of ['alerts', 'forecasts']) {
    await db.collection(name).createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 86400 });
  }
  server.listen(4000, () => console.log('API on :4000'));
})();
