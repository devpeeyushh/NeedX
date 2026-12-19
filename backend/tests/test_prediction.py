from app.prediction import evaluate, fit, predict


def test_constant_and_zero_usage():
    assert fit([5]*90) == (5, 0)
    result = predict([5]*90, 50, 14)
    assert result["gap"] == 20 and result["cover"] == 10
    assert result["status"] == "safe" and result["risk"] == 67
    idle = predict([0]*90, 0, 30)
    assert idle["cover"] is None and idle["risk"] == 0 and idle["alerts"] == []


def test_recent_weight_and_walk_forward_validation():
    growing = [day//7 + 1 for day in range(90)]
    daily, weight = fit(growing)
    assert 0 < weight <= 1 and sum(growing)/90 < daily <= growing[-1]
    held_out = [10]*62 + [30]*28
    assert list(evaluate(held_out))[0] == (210, 140, 140)
    assert list(evaluate(held_out))[:3] == list(evaluate(held_out[:-7]+[900]*7))[:3]


def test_anomalies_and_priority():
    surge = [20]*83 + [50]*7
    item = predict(surge, 0, 7, 90, True)
    assert item["alerts"] == ["weekly_spike", "usage_spike", "inventory_mismatch"]
    assert item["risk"] == 100 and item["status"] == "critical"
    assert predict(surge, 500, 7)["risk"] == predict(surge, 500, 30)["risk"]
    assert predict([10]*90, 800, 14, mismatch=True)["risk"] == 80
    assert predict([10]*90, 100, 14)["risk"] > predict([10]*90, 200, 14)["risk"]
