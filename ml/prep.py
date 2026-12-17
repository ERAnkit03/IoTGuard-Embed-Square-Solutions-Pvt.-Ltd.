import numpy as np
import pandas as pd

FEATURES = ["vibration", "temperature", "pressure"]
LOOKBACK = HORIZON = 24


def hourly(df):
    """Resample one device to 1h and forward-fill short gaps. Longer gaps stay NaN for KNN."""
    df = df.assign(timestamp=pd.to_datetime(df["timestamp"], utc=True)).set_index("timestamp").sort_index()
    out = df[FEATURES].resample("1h").mean().ffill(limit=2)
    if "status" in df:
        out["fail"] = df["status"].eq("fail").resample("1h").max().reindex(out.index).eq(True).astype(int)
    return out


def windows(x, fail):
    """Yield (target_index, input window, next 24h failure flags, next step values)."""
    for t in range(LOOKBACK, len(x) - HORIZON + 1):
        yield t, x[t - LOOKBACK:t], fail[t:t + HORIZON], x[t]
