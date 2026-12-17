import numpy as np
from tensorflow.keras import layers, Model


def explainer_model(model):
    """Single output (highest hourly risk) so SHAP explains one number."""
    x = layers.Reshape((24, 1))(model.outputs[0])
    return Model(model.inputs, layers.GlobalMaxPooling1D()(x))


def contributions(explainer, window):
    """Signed contribution of each sensor, summed over the 24 timesteps."""
    values = explainer.shap_values(window[None])
    return np.array(values).reshape(24, 3).sum(axis=0)
