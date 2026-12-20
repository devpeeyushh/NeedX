from types import SimpleNamespace

from app.emergency import allocate
from test_stock import base, join


def test_drill_capacity_and_priority():
    def site(i, stock, lon):
        return SimpleNamespace(id=i,available=stock,usage=[10]*90,span=89,
                               _mapping=dict(lat=13,lon=lon))
    sites={1:site(1,100,75),2:site(2,0,75.01),3:site(3,460,76)}
    plan=allocate(sites,{1:10},1,10,2)
    assert [r["recipient"] for r in plan["routes"]]==[2,1]
    assert plan["allocated"]==160 and plan["remaining"]==10
    assert plan["covered"]==1 and plan["utilization"]==100
    assert plan["extra"]==140 and plan["first"]>0
    isolated=allocate(sites,{},1,5,2)
    assert isolated["remaining"]==20
    sites[3].available=300
    empty=allocate(sites,{},1,10,2)
    assert not empty["routes"] and empty["first"] is None


def test_scenarios(database,staff_client):
    c=staff_client
    path=base+"/emergency?center=1&radius=25&factor=7&event="
    assert c.get(path+"Flood").status_code==401
    join(database,c,1,"viewer")
    before=c.get(base+"/inventory").json()
    for event,medicine in (("Flood","MED_39"),("Mass casualty","MED_40"),("Epidemic","MED_30")):
        response=c.get(path+event)
        assert response.status_code==200
        data=response.json()
        assert data["medicine"]==medicine and data["extra"]>0
        assert sum(a["gap"] for a in data["affected"])==data["remaining"]+data["allocated"]
        assert "available" not in data["affected"][0]
    assert c.get(path+"Other").status_code==422
    assert c.get(path.replace("factor=7","factor=80")+"Flood").status_code==422
    assert c.get(base+"/inventory").json()==before
