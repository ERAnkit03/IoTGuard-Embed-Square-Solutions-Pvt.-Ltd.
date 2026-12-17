# ⚙️ IoTGuard

### Predictive Maintenance for Industrial Equipment

**Predict machine failures up to 24 hours in advance --- with
explainable AI and a live MERN dashboard.**

IoTGuard is an end-to-end predictive-maintenance platform that ingests
industrial sensor readings, forecasts machine-failure risk with an LSTM
model, explains predictions using SHAP, and streams live readings and
alerts to a React dashboard.

------------------------------------------------------------------------

## ✨ Highlights

-   **24-hour failure forecasting** --- hourly failure probabilities for
    each device.
-   **Explainable predictions** --- SHAP values show which sensor
    signals influenced a forecast.
-   **Live monitoring** --- readings, forecasts, and alerts delivered
    through Socket.IO.
-   **Sensor-data recovery** --- forward-fill for short gaps, followed
    by KNN imputation.
-   **Uncertainty estimation** --- 30 Monte Carlo dropout passes.
-   **Alert-fatigue controls** --- precision-focused threshold tuning
    and hysteresis.
-   **Separated storage** --- raw sensor readings and generated
    forecasts use different collections.

## 🧱 Architecture

``` text
                         ┌──────────────────────┐
                         │   Sensor Simulator   │
                         │      stream.py       │
                         └──────────┬───────────┘
                                    │
                                    ▼
                         ┌──────────────────────┐
                         │      Node.js API     │
                         │   Express + Socket.IO│
                         └──────┬─────────┬─────┘
                                │         │
                    ┌───────────▼─┐   ┌───▼──────────┐
                    │  MongoDB    │   │    Redis     │
                    │ Readings &  │   │ Cache /      │
                    │ Forecasts   │   │ Realtime     │
                    └─────────────┘   └──────────────┘
                                │
                                │
                 ┌──────────────▼──────────────┐
                 │       React Dashboard       │
                 │       Vite + Socket.IO      │
                 └─────────────────────────────┘

                         Node.js API
                              │
                              ▼
                    ┌─────────────────────┐
                    │     FastAPI         │
                    │   LSTM + SHAP       │
                    │  Forecast Service   │
                    └─────────────────────┘
```

### Technology stack

  Layer                      Technologies
  -------------------------- --------------------------------
  Frontend                   React, Vite, Socket.IO Client
  Backend API                Node.js, Express.js, Socket.IO
  Machine learning           Python 3.11, LSTM, SHAP
  ML serving                 FastAPI, Uvicorn
  Data storage               MongoDB
  Cache / realtime support   Redis
  Local infrastructure       Docker Compose

## 🔄 Data flow

1.  The simulator generates timestamped vibration, temperature, and
    pressure readings.
2.  `stream.py` sends sensor batches to the Node.js ingestion API.
3.  The API stores raw readings and makes the latest data available to
    the application.
4.  The FastAPI service runs the LSTM model to estimate failure risk and
    forecast next-hour sensor values.
5.  SHAP produces feature-attribution values to help explain the
    forecast.
6.  Forecasts and alerts are stored separately from raw readings.
7.  Socket.IO broadcasts new readings, forecasts, and alerts to the
    React dashboard.

## 🚀 Getting started

### Prerequisites

Make sure the following are installed:

-   Python **3.11**
-   Node.js **20+**
-   npm
-   Docker and Docker Compose
-   Git

### 1. Start infrastructure

From the project root:

``` bash
docker compose up -d
```

### 2. Set up the ML service

``` bash
cd ml

# Create and activate a virtual environment
python -m venv .venv

# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt

# Generate synthetic sensor data and train the model
python simulate.py
python train.py

# Start the prediction API
uvicorn serve:app --host 0.0.0.0 --port 8000
```

Keep this terminal running.

### 3. Start the Node.js API

Open a new terminal:

``` bash
cd server
npm install
npm start
```

Keep this terminal running.

### 4. Start the React dashboard

Open another terminal:

``` bash
cd client
npm install
npm run dev
```

Open the dashboard at:

**http://localhost:5173**

### 5. Start the sensor stream

Open one more terminal. Make sure the ML virtual environment is active:

``` bash
cd ml
python stream.py
```

The simulator will begin sending readings to the API.

> **Tip:** Start Docker, the ML prediction API, and the Node.js API
> before starting the stream and dashboard.

## 🔌 API reference

The examples below describe the application routes. Use the configured
API base URL for your environment.

  --------------------------------------------------------------------------------------
  Method                  Endpoint                               Description
  ----------------------- -------------------------------------- -----------------------
  `POST`                  `/api/sensors/ingest`                  Ingest an array of
                                                                 sensor readings;
                                                                 responds with
                                                                 `202 Accepted`.

  `GET`                   `/api/predict/:deviceId?horizon=24h`   Return hourly failure
                                                                 probabilities,
                                                                 uncertainty range, and
                                                                 SHAP values.

  `GET`                   `/api/alerts?severity=high&page=1`     Retrieve paginated
                                                                 alerts from the last 24
                                                                 hours.

  `GET`                   `/api/devices`                         List devices and their
                                                                 latest forecasts.

  `GET`                   `/api/readings/:id`                    Retrieve recent
                                                                 readings for a device.
  --------------------------------------------------------------------------------------

### Sensor ingestion payload

`POST /api/sensors/ingest`

``` json
[
  {
    "device_id": "machine-001",
    "timestamp": "2024-01-15T10:00:00Z",
    "vibration": 4.2,
    "temperature": 68.5,
    "pressure": 31.7
  }
]
```

### Realtime events

Socket.IO uses the path `/realtime` and emits:

  Event        Payload purpose
  ------------ ---------------------------------
  `readings`   Newly received sensor readings
  `forecast`   Updated forecast for one device
  `alert`      A newly generated machine alert

## 🧠 Machine-learning approach

### Data preparation

-   Short gaps are forward-filled for up to **2 hours**.
-   Longer gaps are handled using **KNN imputation**.
-   The imputer and scaler are fitted on training data only to avoid
    data leakage.
-   The dataset is split chronologically:
    -   **70%** training
    -   **10%** validation
    -   **20%** testing

### Model outputs

The LSTM model uses two output heads:

1.  **Failure-risk head:** predicts failure probabilities for each of
    the next 24 hourly steps.
2.  **Sensor-forecast head:** predicts the next hour's sensor values.

### Confidence and explainability

-   **Monte Carlo dropout:** 30 forward passes estimate prediction
    uncertainty.
-   **SHAP:** attributes forecast influence to input features, making
    model behaviour easier to inspect.
-   **Alert tuning:** the decision threshold is tuned for precision
    using the F0.5 score, with hysteresis to reduce repeated alert
    toggling.

## 📊 Benchmark results

The following results come from a **time-based test split on synthetic
data**. Running `python train.py` regenerates the metrics in
`ml/metrics.json`.

  Metric                         Result
  -------------------------- ----------
  Forecast horizon             24 hours
  Probability MAE                 0.030
  MAE on failure hours            0.129
  Precision                        0.99
  Recall                           0.91
  Model latency per window       0.2 ms

**Latency note:** The reported 0.2 ms is batched inference without Monte
Carlo dropout or SHAP computation. End-to-end prediction latency will be
higher when those steps are included.

### Next-hour sensor forecast error

  Sensor               RMSE
  ------------- -----------
  Vibration       1.77 mm/s
  Temperature       1.35 °C
  Pressure         1.49 PSI

> **Important:** The failure-hour MAE is 0.129, so the stated target of
> 0.05 has not yet been achieved. These metrics are based on synthetic
> data and should not be interpreted as validated real-factory
> performance.

### SHAP summary

![SHAP summary plot](ml/shap_summary.png)

## 🧪 Run tests

Run each test suite from its respective directory.

### ML tests

``` bash
cd ml
python -m pytest
```

### Backend tests

``` bash
cd server
npm test
```

### Frontend end-to-end tests

Start the full application stack, then run:

``` bash
cd client
npm run e2e
```

## 🗄️ Data storage and scaling

-   Raw sensor readings are stored in a time-series collection.
-   Forecasts are stored in a separate collection, keeping generated
    predictions distinct from source measurements.
-   The supplied Docker Compose setup runs a **single-node MongoDB
    instance**.

For a MongoDB **sharded cluster**, enable sharding and shard the
readings collection:

``` javascript
sh.enableSharding("iotguard")
sh.shardCollection("iotguard.readings", { device_id: 1 })
```

> These commands are intended for a sharded MongoDB deployment; they do
> not turn the single-node Compose setup into a sharded cluster.

## ⚠️ Assumptions and limitations

-   The project currently models three sensor types: vibration,
    temperature, and pressure.
-   The supplied dataset and failure patterns are synthetic.
-   The simulator was adjusted to generate readings across **30 days**,
    making a 24-hour lookback window possible.
-   Failure events are generated as episodes with a **36-hour
    build-up**, rather than independent random points, so the model has
    preceding patterns to learn from.
-   Authentication and authorization are not implemented.
-   Raw readings do not have a TTL index. The sample data is dated 2024,
    so a time-based TTL would remove it immediately if configured
    without changing the data timestamps.

**Production-readiness note:** Before connecting real factory equipment,
validate the model against representative historical plant data, add
authentication and authorization, secure service-to-service
communication, configure monitoring and backups, and establish an
operational process for reviewing alerts.

## 🗂️ Project structure

``` text
IoTGuard/
├── client/             # React + Vite dashboard
├── server/             # Express API and Socket.IO
├── ml/
│   ├── simulate.py     # Synthetic sensor-data generator
│   ├── train.py        # Model training and metrics
│   ├── serve.py        # FastAPI prediction service
│   ├── stream.py       # Sensor stream client
│   ├── requirements.txt
│   ├── metrics.json    # Generated evaluation metrics
│   └── shap_summary.png
└── docker-compose.yml  # Local infrastructure
```

*The structure above is a suggested overview based on the setup
commands; adjust names to match the actual repository.*

------------------------------------------------------------------------

## 📌 Project status

**Prototype / research project** --- demonstrates an end-to-end
predictive-maintenance workflow using synthetic sensor data. Model
performance and operational reliability still need validation with real
equipment data before production use.
