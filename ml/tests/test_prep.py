import numpy as np
import pandas as pd
from prep import hourly, windows


def frame(hours):
    return pd.DataFrame({"timestamp": [f"2024-01-01T{h:02d}:00:00" for h in hours],
                         "vibration": 1.0, "temperature": 2.0, "pressure": 3.0, "status": "normal"})


def test_short_gap_is_filled():
    assert not hourly(frame([0, 3])).vibration.isna().any()


def test_long_gap_left_for_knn():
    assert hourly(frame([0, 6])).vibration.isna().sum() == 3


def test_window_shapes():
    _, x, f, v = next(windows(np.zeros((60, 3)), np.zeros(60)))
    assert x.shape == (24, 3) and f.shape == (24,) and v.shape == (3,)
