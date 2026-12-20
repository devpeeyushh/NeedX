from base64 import b64decode
import csv

from sqlalchemy import text

from test_stock import base, join


def test_daily_snapshot(database,staff_client):
    c=staff_client
    route=base+"/brief/"
    assert c.get(route+"pdf").status_code==401
    join(database,c,1,"viewer")
    result=c.get(route+"csv").json()
    rows=list(csv.reader(b64decode(result["data"]).decode("utf-8-sig").splitlines()))
    assert len(rows)==75 and rows[1][0]==result["day"]
    assert b64decode(c.get(route+"pdf").json()["data"]).startswith(b"%PDF")
    assert c.get(route+"html").status_code==422
    assert c.get(route+"csv").json()==result
    assert database.scalar(text("SELECT count(*) FROM regional_briefs WHERE day=stock_day()"))==1
