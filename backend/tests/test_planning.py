from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy import text

from app.planning import allocate, surplus
from test_stock import base, join


def test_strategies_and_unfilled_demand():
    def donor(i):
        return SimpleNamespace(id=i, name=str(i))
    options = [(donor(i), i, i*10) for i in range(1, 5)]
    legs, left = allocate(options.copy(), 40, "fewest")
    assert [l["donor"] for l in legs] == [4] and not left
    legs, left = allocate(options.copy(), 45, "nearest")
    assert [l["units"] for l in legs] == [10, 20, 15] and not left
    legs, left = allocate(options.copy(), 100, "fewest")
    assert len(legs) == 3 and left == 10
    assert allocate([], 50, "nearest") == ([], 50)
    row = SimpleNamespace(usage=[5]*7+[1]*83, span=89, available=159)
    assert surplus(row) == 9
    row.usage.reverse()
    assert surplus(row) == 119
    row.span = 91
    assert surplus(row) == 0


def test_plan_requires_review_and_reserve(database, staff_client):
    c = staff_client
    preview = base+"/plan?medicine=MED_01&units=50000"
    submit = base+"/plans"
    join(database, c, 2, "viewer")
    assert c.get(preview).status_code == 403
    join(database, c, 2, "manager")
    data = c.get(preview).json()
    assert len(data["legs"]) == 3 and data["remaining"] > 0
    legs = [dict(donor=r["donor"], units=r["units"]) for r in data["legs"]]
    assert all(r["donor"] != 2 for r in legs)
    payload = dict(medicine="MED_01", units=50000, strategy="fewest",
                   legs=legs, request_id=str(uuid4()))
    forged = [*legs[:-1], dict(legs[-1], units=1)]
    assert c.post(submit, json=dict(payload, legs=forged)).status_code == 409
    assert not c.get(base+"/transfers").json()
    response = c.post(submit, json=payload)
    assert response.status_code == 201
    assert len(response.json()) == 3
    assert c.post(submit, json=payload).status_code == 409
    assert c.get(preview).json()["pending"] == sum(r["units"] for r in legs)
    donor = legs[0]["donor"]
    join(database, c, donor, "admin")
    approve = base+"/transfers/"+str(response.json()[0]["id"])+"/approve"
    database.execute(text("UPDATE inventory SET stock=:qty WHERE facility_id=:id AND medicine_id='MED_01'"),
                     dict(qty=legs[0]["units"], id=donor))
    assert c.post(approve).status_code == 409
    database.execute(text("UPDATE inventory SET stock=90000 WHERE facility_id=:id AND medicine_id='MED_01'"),
                     dict(id=donor))
    assert c.post(approve).is_success
    join(database, c, 2, "manager")
    assert c.get(preview).json()["incoming"] == legs[0]["units"]
