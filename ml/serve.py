import joblib
import numpy as np
import pandas as pd
import shap
from fastapi import FastAPI
from pydantic import BaseModel
from tensorflow.keras.models import load_model
from prep import FEATURES, hourly
from model_utils import explainer_model, contributions

app = FastAPI(title="IoTGuard ML")
model = load_model("model.h5", compile=False)
art = joblib.load("artifacts.joblib")
explainer = shap.GradientExplainer(explainer_model(model), art["background"])


class Device(BaseModel):
    device_id: int
    readings: list[dict]


class Batch(BaseModel):
    devices: list[Device]
    explain: bool = False


@app.post("/predict/batch")
def predict(batch: Batch):
    ids, inputs = [], []
    for d in batch.devices:
        h = hourly(pd.DataFrame(d.readings))[FEATURES].tail(24)
        if len(h) == 24:  # needs a full day of history
            ids.append(d.device_id)
            inputs.append(art["scaler"].transform(art["imputer"].transform(h.values)))
    if not ids:
        return []
    x = np.array(inputs, dtype="float32")
    # MC dropout: 30 stochastic passes give an uncertainty band
    runs = np.stack([model(x, training=True)[0].numpy() for _ in range(30)])
    mean = runs.mean(axis=0)
    low, high = np.percentile(runs.max(axis=2), [5, 95], axis=0)
    out = []
    for i, device_id in enumerate(ids):
        risk = float(mean[i].max())
        item = {"device_id": device_id, "risk": risk, "low": float(low[i]), "high": float(high[i]),
                "probs": mean[i].tolist(), "threshold": art["threshold"], "shap": None}
        if batch.explain or risk >= art["threshold"]:
            item["shap"] = dict(zip(FEATURES, contributions(explainer, x[i]).tolist()))
        out.append(item)
    return out
