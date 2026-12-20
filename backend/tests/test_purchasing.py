from uuid import uuid4
from test_stock import base, join
from test_lots import batch
from app.live import scoped

vendors = base+"/suppliers"
purchases = base+"/purchases"


def test_purchase_and_receipt(database,staff_client):
    c = staff_client
    vendor = dict(name="Test vendor", contact="desk", lead=5)
    join(database,c,1,"admin")
    vid = c.post(vendors,json=vendor).json()["id"]
    assert c.post(vendors,json=vendor).status_code == 409
    order = dict(supplier=vid,medicine="MED_01",units=10,cost="8.90",request_id=str(uuid4()))
    join(database,c,2,"admin")
    assert c.post(purchases,json=order).status_code == 409
    assert not c.get(base+"/purchasing").json()["suppliers"]
    join(database,c,1,"viewer")
    assert c.post(purchases,json=order).status_code == 403
    join(database,c,1,"manager")
    assert c.post(vendors,json=vendor).status_code == 403
    path = purchases+"/"+str(c.post(purchases,json=order).json()["id"])
    assert c.post(purchases,json=order).status_code == 409
    assert c.post(path+"/approve").status_code == 403
    assert c.post(path+"/receive",json=batch(database,"early")).status_code == 409
    assert c.get(base+"/plan?medicine=MED_01&units=15").json()["needed"] == 5
    join(database,c,2,"admin")
    assert c.post(path+"/approve").status_code == 404
    join(database,c,1,"admin")
    assert c.post(path+"/approve").is_success
    assert c.get(base+"/purchasing").json()["orders"][0]["expected"]
    assert c.post(path+"/receive",json=batch(database,"invalid",-1)).status_code == 422
    assert c.post(path+"/receive",json=batch(database,"order")).is_success
    assert c.post(path+"/receive",json=batch(database,"order")).status_code == 409
    assert c.post(path+"/cancel").status_code == 409
    item = c.get(base+"/batches").json()["lots"][0]
    assert item["units"] == 10 and float(item["cost"]) == 8.90
    assert c.get(base+"/plan?medicine=MED_01&units=15").json()["needed"] == 15
    assert c.post(vendors+"/"+str(vid),json=dict(vendor,active=False)).is_success
    assert c.post(purchases,json=dict(order,request_id=str(uuid4()))).status_code == 409
    assert scoped(dict(kind="purchasing",hospitals=[1]),-1) is None
