from app.twin import run
from test_stock import base, join


def test_pressure_spreads_and_units_are_conserved():
    stock={1:0,2:5,3:10}
    args=stock,{1:2,2:1,3:1},{1:[2],2:[3],3:[2]},1,7,100,100,2
    emergency=run(*args,0)
    f=emergency["frames"]
    assert f[1]["routes"]==[[1,2,2]]
    assert f[3]["routes"]==[[2,3,1]]
    assert f[-1]["unmet"]==28-sum(stock.values())
    assert emergency["recovery"] is None
    relief=run(*args,12)
    assert relief["frames"][:2]==f[:2]
    assert relief["recovery"]==2 and relief["frames"][-1]["unmet"]==1
    assert stock=={1:0,2:5,3:10}


def test_twin_is_read_only(database,staff_client):
    path=base+"/twin"
    params=dict(center=67,medicine="MED_30",horizon=7,demand=300,stock=0,arrival=2,delivery=5000)
    c=staff_client
    assert c.get(path,params=params).status_code==401
    join(database,c,67,"viewer")
    before=c.get(base+"/inventory").json()
    for days in (7,14,30):
        r=c.get(path,params=dict(params,horizon=days)).json()
        assert len(r["sites"])==74 and len(r["catalog"])==50
        normal,shock,relief=r["paths"]
        assert all(len(p["frames"])==days+1 for p in r["paths"])
        assert 67 in shock["frames"][1]["short"]
        assert 67 not in relief["frames"][2]["short"]
        assert relief["frames"][1]==shock["frames"][1]
        assert "balance" not in normal["frames"][0]
    for edit in (dict(arrival=8),dict(delivery=-1),dict(medicine="invalid"),dict(horizon=90)):
        assert c.get(path,params=dict(params,**edit)).status_code==422
    assert c.get(base+"/inventory").json()==before
