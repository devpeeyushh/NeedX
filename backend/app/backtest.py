"""Reproduce the synthetic weekly comparison without modifying inventory."""
from app.forecast import weekly_errors
from app.seed import load
from app.prediction import evaluate


def compare(histories):
    count = total = long_error = recent_error = 0
    for usage in histories:
        for start, actual, error in weekly_errors(usage):
            weights = (6, 4, 4, 2, 2, 1, 1)
            week = reversed(usage[start-7:start])
            recent = sum(units * weight for units, weight in zip(week, weights)) / 20
            recent_error += abs(7 * max(1, recent) - actual)
            long_error += error
            total += actual
            count += 1
    if not total:
        raise ValueError("No recorded usage for evaluation")
    return count, long_error / total, recent_error / total


if __name__ == "__main__":
    _, histories = load()
    count, longer, recent = compare(histories.values())
    print(f"{count} synthetic weekly forecasts. Aggregate absolute error / total usage")
    adaptive = baseline = total = 0
    for series in histories.values():
        for actual, error, reference in evaluate(series):
            adaptive += error
            baseline += reference
            total += actual
    print(f"Adaptive {adaptive / total:.4%} | Phase 4 {baseline / total:.4%}")
    print(f"Expanding mean {longer:.2%} | Weighted 7-day mean {recent:.2%}")
