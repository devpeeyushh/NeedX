"""Fit a bounded demand model separately to each supply's observed history."""
from functools import lru_cache
from math import ceil, sqrt

from app.inventory import round_tenth, severity


def fit(history):
    # Least squares on past weekly changes, shrunk toward the expanding mean.
    # Each target week ends before the forecast origin.
    cross = squared = 0
    for start in range(28, len(history) - 6, 7):
        baseline = sum(history[:start]) / start
        change = sum(history[start-7:start]) / 7 - baseline
        outcome = sum(history[start:start+7]) / 7 - baseline
        cross += change * outcome
        squared += change * change
    mean = sum(history) / len(history)
    recent = sum(history[-7:]) / 7
    penalty = max(1, mean * .25) ** 2
    weight = min(1, max(0, cross / (squared + penalty)))
    return mean + weight * (recent - mean), weight


def evaluate(history):
    # Refit at each origin. No validation observation enters its own forecast.
    for start in range(62, 90, 7):
        past = history[:start]
        actual = sum(history[start:start+7])
        adaptive = fit(past)[0] * 7
        baseline = sum(past) * 7 / start
        yield actual, abs(adaptive - actual), abs(baseline - actual)


def signals(history, today, mismatch):
    prior = history[:-7]
    average = sum(prior) / len(prior)
    deviation = sqrt(sum((v - average)**2 for v in prior) / len(prior))
    alerts = []
    if sum(history[-7:])/7 > average + max(1, .35*average, 3*deviation/sqrt(7)):
        alerts.append("weekly_spike")
    if today > average + max(1, .5*average, 3*deviation):
        alerts.append("usage_spike")
    if mismatch:
        alerts.append("inventory_mismatch")
    return alerts


@lru_cache(maxsize=4096)
def trained(series):
    # Only immutable observations are cached. Never cache live stock or alerts.
    return (*fit(series), round_tenth(sum(e for _, e, _ in evaluate(series))/4))


def predict(history, available, horizon, today=0, mismatch=False):
    daily, weight, error = trained(tuple(history))
    cover = available / daily if daily else None
    need = ceil(daily * horizon - 1e-9)
    alerts = signals(history, today, mismatch)
    # Priority index, not a probability. Use a fixed window across horizons.
    pressure = max(0, 1 - cover/30) if daily else 0
    risk = min(100, round(pressure*100) + (10 if alerts else 0))
    if mismatch:
        risk = max(80, risk)
    return dict(daily=round_tenth(daily), weight=round(weight, 3),
                weekly_mae=error,
                demand=need, gap=max(0, ceil(need - available)),
                cover=round_tenth(cover) if daily else None,
                status=severity(cover) if daily else "safe",
                risk=risk, alerts=alerts, usage_24h=today, recent=round_tenth(sum(history[-7:])/7))
