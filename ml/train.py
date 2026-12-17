import json, time
import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import shap
import tensorflow as tf
from sklearn.impute import KNNImputer
from sklearn.metrics import precision_score, recall_score
from sklearn.preprocessing import StandardScaler
from tensorflow.keras import layers, Model
from prep import FEATURES, hourly, windows
from model_utils import explainer_model, contributions

tf.keras.utils.set_random_seed(42)
frames = [hourly(g) for _, g in pd.read_csv("iot_sensors_stream.csv").groupby("device_id")]
# fit imputer and scaler on the training period only, to avoid leakage
train_rows = np.vstack([f[FEATURES].values[:int(len(f) * .7)] for f in frames])
imputer = KNNImputer(n_neighbors=5).fit(train_rows)
scaler = StandardScaler().fit(imputer.transform(train_rows))

sets = {k: ([], [], []) for k in ("train", "val", "test")}
for f in frames:
    x = scaler.transform(imputer.transform(f[FEATURES].values))
    n = len(f)
    for t, xw, yf, yv in windows(x, f["fail"].values):
        end = t + 24
        split = "train" if end <= .7 * n else "val" if t >= .7 * n and end <= .8 * n else "test" if t >= .8 * n else None
        if split:
            for bucket, item in zip(sets[split], (xw, yf, yv)):
                bucket.append(item)
(Xtr, Ftr, Vtr), (Xva, Fva, Vva), (Xte, Fte, Vte) = [[np.array(a, dtype="float32") for a in s] for s in sets.values()]

inp = layers.Input((24, 3))
h = layers.LSTM(128, return_sequences=True)(inp)
h = layers.Dropout(.3)(h)
h = layers.LSTM(64)(h)
h = layers.Dropout(.3)(h)
model = Model(inp, [layers.Dense(24, activation="sigmoid", name="risk")(h),
                    layers.Dense(3, name="values")(h)])
model.compile("adam", ["binary_crossentropy", "mse"])
model.fit(Xtr, [Ftr, Vtr], validation_data=(Xva, [Fva, Vva]), epochs=30, batch_size=128, verbose=2,
          callbacks=[tf.keras.callbacks.EarlyStopping(patience=4, restore_best_weights=True)])

# threshold picked on validation, favouring precision (false alarms cost downtime)
pv = model.predict(Xva)[0].max(axis=1)
yv = Fva.max(axis=1)
def f_half(th):
    p = precision_score(yv, pv > th, zero_division=0)
    r = recall_score(yv, pv > th, zero_division=0)
    return 1.25 * p * r / (.25 * p + r + 1e-9)
threshold = float(max(np.arange(.3, .96, .05), key=f_half))

start = time.time()
prob, vals = model.predict(Xte)
latency = (time.time() - start) / len(Xte) * 1000
err = scaler.inverse_transform(vals) - scaler.inverse_transform(Vte)
pred, truth = prob.max(axis=1) > threshold, Fte.max(axis=1)
metrics = {
    "horizon": "24h", "prob_mae": float(np.abs(prob - Fte).mean()),
    "anomaly_prob_mae": float(np.abs(prob - Fte)[Fte == 1].mean()),
    "value_rmse": dict(zip(FEATURES, np.sqrt((err ** 2).mean(axis=0)).round(3).tolist())),
    "precision": float(precision_score(truth, pred, zero_division=0)),
    "recall": float(recall_score(truth, pred, zero_division=0)),
    "threshold": threshold, "latency_ms_per_window": latency,
}
print(json.dumps(metrics, indent=2))
json.dump(metrics, open("metrics.json", "w"), indent=2)

background = Xtr[np.random.choice(len(Xtr), 100, replace=False)]
model.save("model.h5")
joblib.dump({"imputer": imputer, "scaler": scaler, "threshold": threshold, "background": background}, "artifacts.joblib")

sample = Xte[np.argsort(prob.max(axis=1))[-20:]]
explainer = shap.GradientExplainer(explainer_model(model), background)
impact = np.mean([np.abs(contributions(explainer, s)) for s in sample], axis=0)
plt.bar(FEATURES, impact)
plt.title("Mean |SHAP| on 20 highest-risk windows")
plt.savefig("shap_summary.png", dpi=120)
