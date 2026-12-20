from datetime import timedelta
from uuid import uuid4
from sqlalchemy import text

from test_stock import base, join


def batch(db, name, days=20):
    now = db.scalar(text("SELECT stock_day()"))
    return dict(batch=name, manufactured=str(now-timedelta(days=30)),
                expires=str(now+timedelta(days=days)), cost="12.50")


def change(c, kind, qty, **extra):
    return c.post(base+"/movements", json=dict(kind=kind, medicine="MED_01", units=qty,
                  note="Demo", request_id=str(uuid4()), **extra))


def test_fefo_disposal(database, staff_client):
    c = staff_client
    join(database,c,1,"manager")
    assert change(c,"receipt",9,lot=batch(database,"invalid",-1)).status_code == 422
    for name, days in [("later",50),("first",2)]:
        assert change(c,"receipt",8,lot=batch(database,name,days)).is_success
    assert change(c,"usage",10).is_success
    history = c.get(base+"/movements").json()
    assert history[0]["batches"] == [{"batch":"first","units":8},{"batch":"later","units":2}]
    result = c.get(base+"/batches").json()
    lot = result["lots"][0]
    assert lot["units"] == 6 and result["stats"]["used_soon"] == 8
    assert change(c,"loss",6,disposal=lot["id"]).status_code == 409
    database.execute(text("UPDATE lots SET expires=stock_day()-1 WHERE id=:id"),lot)
    assert change(c,"usage",1741).status_code == 409
    item = next(i for i in c.get(base+"/inventory").json() if i["id"] == "MED_01")
    assert item["available"] == 1740 and item["expired"] == 6
    join(database,c,2,"admin")
    assert not c.get(base+"/batches").json()["lots"]
    assert change(c,"loss",6,disposal=lot["id"]).status_code == 409
    join(database,c,1,"admin")
    assert change(c,"loss",6,disposal=lot["id"]).is_success
    result = c.get(base+"/batches").json()
    assert not result["lots"] and float(result["stats"]["loss_inr"]) == 75
    assert change(c,"loss",6,disposal=lot["id"]).status_code == 409


def test_expiry_in_transit(database, staff_client):
    c = staff_client
    join(database,c,2,"manager")
    transfer = c.post(base+"/transfers",json=dict(donor=1,medicine="MED_01",units=10,request_id=str(uuid4())))
    path = base+"/transfers/"+str(transfer.json()["id"])
    join(database,c,1,"admin")
    assert change(c,"receipt",8,lot=batch(database,"shipment")).is_success
    assert c.post(path+"/approve").is_success
    assert c.post(path+"/dispatch").is_success
    database.execute(text("UPDATE lots SET expires=stock_day()-1 WHERE batch='shipment'"))
    join(database,c,2,"manager")
    assert c.post(path+"/receive").is_success
    item = next(i for i in c.get(base+"/inventory").json() if i["id"] == "MED_01")
    assert item["available"] == 27 and item["expired"] == 8
    assert c.get(base+"/batches").json()["lots"][0]["batch"] == "shipment"
