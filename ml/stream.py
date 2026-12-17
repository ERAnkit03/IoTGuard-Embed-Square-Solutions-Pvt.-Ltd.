"""Replays the CSV into the ingest API. The first 30h go in quickly, then 1000 readings/min."""
import time
import pandas as pd
import requests

df = pd.read_csv("iot_sensors_stream.csv").sort_values("timestamp").drop(columns="status")
warm = int((df.timestamp < "2024-01-02T06:00:00").sum())


def send(part):
    requests.post("http://localhost:4000/api/sensors/ingest", json=part.to_dict("records"), timeout=30).raise_for_status()


for i in range(0, warm, 1000):
    send(df.iloc[i:min(i + 1000, warm)])
for i in range(warm, len(df), 100):
    send(df.iloc[i:i + 100])
    time.sleep(6)
