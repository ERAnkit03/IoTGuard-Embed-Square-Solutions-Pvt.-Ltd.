import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Bar, BarChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';

const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const pct = (v) => `${Math.round(v * 100)}%`;
const level = (d) => (d.alert ? 'high' : d.risk >= d.threshold - 0.2 ? 'watch' : 'ok');

const columns = [
  { header: 'Machine', accessorKey: 'device_id' },
  { header: 'Severity', accessorKey: 'severity' },
  { header: 'Risk', accessorKey: 'risk', cell: (c) => pct(c.getValue()) },
  { header: 'Raised at', accessorKey: 'createdAt', cell: (c) => new Date(c.getValue()).toLocaleTimeString() },
];

function Alerts({ data }) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });
  if (!data.length) return <p>No alerts in the last 24 hours.</p>;
  return (
    <table>
      <thead>{table.getHeaderGroups().map((g) => (
        <tr key={g.id}>{g.headers.map((h) => <th key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>
      ))}</thead>
      <tbody>{table.getRowModel().rows.map((row) => (
        <tr key={row.id}>{row.getVisibleCells().map((c) => <td key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}</tr>
      ))}</tbody>
    </table>
  );
}

function Detail({ device }) {
  const [readings, setReadings] = useState([]);
  const [info, setInfo] = useState(null);
  const id = device.device_id;
  useEffect(() => { get(`/api/predict/${id}`).then(setInfo); }, [id]);
  useEffect(() => { get(`/api/readings/${id}`).then((r) => setReadings(r || [])); }, [id, device.createdAt]);

  const shap = info?.shap ? Object.entries(info.shap).map(([sensor, value]) => ({ sensor, value })) : [];
  const top = [...shap].sort((a, b) => b.value - a.value)[0];
  return (
    <section>
      <h2>Machine {id}: {pct(device.risk)} failure risk</h2>
      <p>Likely range {pct(device.low)} to {pct(device.high)} over the next 24 hours.</p>
      {top && <p>{top.value > 0 ? `Biggest driver of risk: ${top.sensor}.` : 'No sensor is pushing the risk up.'}</p>}
      <ResponsiveContainer height={180}>
        <BarChart data={shap} layout="vertical">
          <XAxis type="number" /><YAxis type="category" dataKey="sensor" width={90} /><Tooltip />
          <Bar dataKey="value" fill="#c2371f" />
        </BarChart>
      </ResponsiveContainer>
      <h3>Sensor readings</h3>
      {[['vibration', '#1d4e89'], ['temperature', '#b8741a'], ['pressure', '#2f7d5c']].map(([key, color]) => (
        <div key={key}>
          <span>{key}</span>
          <ResponsiveContainer height={110}>
            <LineChart data={readings}>
              <XAxis dataKey="timestamp" hide /><YAxis domain={['auto', 'auto']} width={40} /><Tooltip />
              <Line dataKey={key} stroke={color} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ))}
    </section>
  );
}

export default function App() {
  const [devices, setDevices] = useState({});
  const [alerts, setAlerts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [riskOnly, setRiskOnly] = useState(false);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    const loadAlerts = () => get('/api/alerts').then((r) => setAlerts(r?.items || []));
    const loadDevices = () => get('/api/devices').then((list) =>
      list && setDevices(Object.fromEntries(list.map((d) => [d.device_id, d]))));
    const socket = io({ path: '/realtime' });
    socket.on('connect', () => { setOnline(true); loadDevices(); loadAlerts(); });
    socket.on('disconnect', () => setOnline(false));
    socket.on('forecast', (f) => setDevices((all) => ({ ...all, [f.device_id]: f })));
    socket.on('alert', loadAlerts);
    return () => socket.close();
  }, []);

  const shown = Object.values(devices).filter(
    (d) => String(d.device_id).includes(query) && (!riskOnly || d.alert));

  return (
    <main>
      <header>
        <h1>IoTGuard shop floor</h1>
        <span>{online ? 'Live' : 'Reconnecting'}</span>
      </header>
      <input aria-label="Machine number" placeholder="Find machine number" value={query} onChange={(e) => setQuery(e.target.value)} />
      <label><input type="checkbox" checked={riskOnly} onChange={(e) => setRiskOnly(e.target.checked)} /> At risk only</label>
      <div className="grid">
        {shown.map((d) => (
          <button key={d.device_id} className={`tile ${level(d)}`} onClick={() => setSelected(d.device_id)}>
            <strong>{d.device_id}</strong>{pct(d.risk)}
          </button>
        ))}
      </div>
      {!shown.length && <p>No machines to show. Start the stream, or clear the filters.</p>}
      {devices[selected] && <Detail key={selected} device={devices[selected]} />}
      <h2>Alerts</h2>
      <Alerts data={alerts} />
    </main>
  );
}
