// Hysteresis stops an alert from flapping when risk hovers around the threshold.
function nextAlertState(active, risk, threshold) {
  const now = active ? risk >= threshold - 0.15 : risk >= threshold;
  return { active: now, raise: now && !active };
}
module.exports = { nextAlertState };
