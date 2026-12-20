from uuid import uuid4

from test_stock import base, join

path = base+"/intelligence"


def test_question_scope(database, staff_client):
    c = staff_client
    assert c.get(path).status_code == 401
    join(database,c,2,"viewer")
    r = c.get(path,params={"q":"Which hospitals will run out of oxygen in seven days?"}).json()
    assert r["days"] == 7 and r["scope"].startswith("Oxygen")
    assert len(r["rows"]) == 74 and not r["available"]
    assert all(("picks" in row)==(row["id"]==2) for row in r["rows"])
    assert r["score"] == round(100*r["safe"]/74,1)
    r = c.get(path,params={"q":"Where is oxygen available in 14 days?"}).json()
    assert r["available"] and r["days"]==14
    for q in ("oxygen or amoxicillin", "oxygen in 90 days", "delete stock"):
        assert c.get(path,params={"q":q}).status_code==422


def test_recommendation_lifecycle(database,staff_client):
    c=staff_client
    join(database,c,2,"manager")
    site=next(r for r in c.get(path).json()["rows"] if r["id"]==2)
    item=site["picks"][0]
    preview=c.get(base+"/plan",params=dict(medicine=item["medicine"],units=item["gap"])).json()
    legs=[dict(donor=l["donor"],units=l["units"]) for l in preview["legs"]]
    assert legs and not c.get(path).json()["history"]
    payload=dict(legs=legs,request_id=str(uuid4()),medicine=item["medicine"],
                 strategy="fewest",recommendation=7,units=item["gap"])
    assert c.post(base+"/plans",json=dict(payload,recommendation=30)).status_code==409
    result=c.post(base+"/plans",json=payload)
    assert result.status_code==201
    assert c.get(path).json()["history"][0]["legs"][0]["status"]=="pending"
    join(database,c,legs[0]["donor"],"admin")
    assert c.get(path).json()["history"]==[]
    route=base+"/transfers/"+str(result.json()[0]["id"])
    assert c.post(route+"/approve").is_success
    assert c.post(route+"/dispatch").is_success
    join(database,c,2,"manager")
    assert c.post(route+"/receive").is_success
    leg=c.get(path).json()["history"][0]["legs"][0]
    assert leg["approved"] and leg["status"]=="received"
