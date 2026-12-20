from uuid import uuid4

from sqlalchemy import text

from test_stock import base, join
from app.logistics import corridors

fleet = base+"/fleet"
transfers = base+"/transfers"


def request(c):
    response = c.post(transfers,json=dict(donor=1,medicine="MED_01",units=4,request_id=str(uuid4())))
    return response.json()["id"]


def create(c,kind,chilled=False):
    return c.post(fleet,json=dict(label=uuid4().hex,kind=kind,chilled=chilled)).json()["id"]


def test_route_tradeoff():
    local, bypass = corridors(50, False)
    assert local["cost"] < bypass["cost"]
    assert local["minutes"] > bypass["minutes"]
    assert corridors(50, True)[0]["cost"] > local["cost"]


def test_vehicle_lock_and_handover(database,staff_client):
    c = staff_client
    join(database,c,2,"admin")
    first, next_id = request(c), request(c)
    path = f"{transfers}/{first}"
    other = f"{transfers}/{next_id}"
    label = f"{base}/journeys/{first}/label"
    foreign = create(c,"vehicle",True)
    join(database,c,1,"manager")
    assert c.post(fleet,json=dict(label="Ambulance",kind="vehicle")).status_code == 403
    join(database,c,1,"admin")
    vehicle, driver = create(c,"vehicle",True),create(c,"driver")
    assert len(c.get(fleet).json()) == 2
    for p in (path,other):
        assert c.post(p+"/approve").is_success
    assert len(c.get(f"{base}/journeys/{first}/options").json()) == 2
    body = dict(driver=driver, vehicle=vehicle, urgent=True, chilled=True)
    assert c.post(path+"/dispatch",json=dict(body,vehicle=foreign)).status_code == 409
    assert c.post(f"{fleet}/{vehicle}/disable").is_success
    assert c.post(path+"/dispatch",json=body).status_code == 409
    assert c.post(f"{fleet}/{vehicle}/enable").is_success
    assert c.post(path+"/dispatch",json=body).is_success
    assert c.post(other+"/dispatch",json=body).status_code == 409
    assert c.post(f"{fleet}/{driver}/disable").status_code == 409
    old = c.post(label).json()
    current = c.post(label).json()
    assert current["image"].startswith("data:image/png")
    assert current["code"] != database.scalar(text("SELECT proof FROM journeys WHERE transfer=:id"),{"id":first})
    join(database,c,2,"manager")
    assert c.post(label).status_code == 404
    assert c.post(path+"/receive").status_code == 409
    assert c.post(path+"/receive",json=dict(code=old["code"])).status_code == 409
    controls = f"{base}/journeys/{first}/simulate/"
    assert c.post(controls+"delay").status_code == 403
    join(database,c,1,"manager")
    assert c.post(controls+"delay").is_success
    assert c.post(controls+"excursion").is_success
    details = c.get(base+"/map").json()["journeys"][0]
    assert details["warning"] and details["delay"] == 15 and details["vehicle"]
    from app.inventory import map_snapshot
    snapshot = map_snapshot(database)["journeys"][0]
    assert snapshot["vehicle"] is None and "driver" not in snapshot and "proof" not in snapshot
    join(database,c,3,"admin")
    assert not c.get(base+"/logistics").json()["trips"]
    assert c.post(controls+"review").status_code == 404
    join(database,c,2,"manager")
    assert c.post(controls+"review").status_code == 403
    assert c.post(path+"/receive",json=dict(code=current["code"])).status_code == 409
    join(database,c,2,"admin")
    assert c.post(controls+"review").is_success
    assert c.post(path+"/receive",json=dict(code=current["code"])).is_success
    report = c.get(base+"/logistics").json()
    assert report["stats"]["delivered"] == report["stats"]["excursions"] == report["stats"]["delayed"] == 1
    assert report["trips"][0]["driver"] is None
    assert c.post(path+"/receive",json=dict(code=current["code"])).status_code == 409
    join(database,c,1,"admin")
    assert c.post(other+"/dispatch",json=body).is_success
