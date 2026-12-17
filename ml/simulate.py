"""Sensor stream generator. Based on the assignment snippet, with two changes (see README):
readings are spread over 30 days, and failures are episodes with a 36h build-up."""
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

rng = np.random.default_rng(42)
DEVICES, SAMPLES = 50, 2000
STEP = 30 * 24 * 60 / SAMPLES  # minutes
rows = []
for dev in range(1, DEVICES + 1):
    episodes = [(k * 180 + rng.integers(45, 125), rng.dirichlet([1, 1, 1]) * 3) for k in range(4)]
    for i in range(SAMPLES):
        hour = i * STEP / 60
        vib = np.sin(hour / 24 * 2 * np.pi) * 5 + 10 + rng.normal(0, 1)
        temp, press, status = 40 + rng.normal(0, 1.5), 100 + rng.normal(0, 2), "normal"
        for start, (wv, wt, wp) in episodes:
            if start - 36 <= hour < start:  # gradual wear
                r = ((hour - start + 36) / 36) ** 2
                vib, temp, press = vib + 8 * wv * r, temp + 5 * wt * r, press - 4 * wp * r
                status = "degraded" if r > 0.25 else status
            elif start <= hour < start + 18:  # exponential spikes
                vib += 8 * wv + rng.exponential(5)
                temp += 5 * wt + rng.exponential(3)
                press -= 4 * wp + rng.exponential(2)
                status = "fail"
        if rng.random() < 0.05:  # sensor blackout
            continue
        ts = datetime(2024, 1, 1) + timedelta(minutes=i * STEP)
        rows.append((dev, ts.isoformat(), round(vib, 2), round(temp, 2), round(press, 2), status))
df = pd.DataFrame(rows, columns=["device_id", "timestamp", "vibration", "temperature", "pressure", "status"])
df.to_csv("iot_sensors_stream.csv", index=False)
print(f"Generated {len(df)} readings for {DEVICES} devices")
