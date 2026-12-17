# IoTGuard: predictive maintenance for factory equipment

LSTM forecasting of machine failure over the next 24 hours, with SHAP explanations and a live MERN dashboard.

    stream.py -> Node API -> MongoDB / Redis -> Socket.IO -> React
                    |
                 FastAPI (LSTM + SHAP)

## Setup
Needs Python 3.11, Node 20+ and Docker. Run each service in its own terminal.

    docker compose up -d

    cd ml
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    python simulate.py
    python train.py
    uvicorn serve:app --port 8000

    cd server && npm install && npm start
    cd client && npm install && npm run dev      # http://localhost:5173
    cd ml && python stream.py                    # with the venv active

## API
| Call | Purpose |
|---|---|
| POST /api/sensors/ingest | Array of {device_id, timestamp, vibration, temperature, pressure}; returns 202 |
| GET /api/predict/:deviceId?horizon=24h | Hourly probabilities, range and SHAP values |
| GET /api/alerts?severity=high&page=1 | Alerts from the last 24h, 20 per page |
| GET /api/devices, /api/readings/:id | Latest forecasts, recent readings |

Socket.IO (path /realtime) emits `readings` (the new readings), `forecast` (one device) and `alert`.

## Design notes
- Gaps: forward-fill up to 2 hours, then KNN. Imputer and scaler are fitted on training data only.
- Split is by time: 70% train, 10% validation, 20% test.
- The model has two heads: 24 hourly failure probabilities and next-hour sensor values.
- Uncertainty: 30 Monte Carlo dropout passes.
- Alert fatigue: threshold tuned for precision (F0.5), plus hysteresis.
- Forecasts live in their own collection; raw readings stay in the time-series collection.

## Changes to the provided simulation
- The original spacing puts 2000 samples into about 93 minutes, so a 24h lookback is impossible. Readings now cover 30 days.
- The original failures are independent random points, so nothing precedes them. Failures are now episodes with a 36h build-up.

## Sharding
The compose file runs a single node. On a sharded cluster:

    sh.enableSharding("iotguard")
    sh.shardCollection("iotguard.readings", { device_id: 1 })

## Benchmarks
Time-based test split, synthetic data. `python train.py` rewrites these in `ml/metrics.json`.

| Horizon | Probability MAE | MAE on failure hours | Precision / Recall | Model latency per window |
|---|---|---|---|---|
| 24h | 0.030 | 0.129 (target 0.05 not met) | 0.99 / 0.91 | 0.2 ms (batched, without MC dropout or SHAP) |

Next-hour RMSE: vibration 1.77 mm/s, temperature 1.35 C, pressure 1.49 PSI.

![SHAP summary](ml/shap_summary.png)

## Tests
    cd ml && python -m pytest
    cd server && npm test
    cd client && npm run e2e     # with the whole stack running

## Assumptions and limits
Three sensors only, synthetic data, no authentication. Raw readings have no TTL because the data is dated 2024 and would expire at once.
