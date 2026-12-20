"""Explainable, bounded questions over synthetic inventory. No external service."""
import re
from math import ceil

from fastapi import HTTPException, Query
from sqlalchemy import text

from app.forecast import observations, complete, window
from app.prediction import trained


def question(q: str = Query("", max_length=150), horizon: int = 7):
    return q.strip().lower(), window(horizon)


def interpret(q, days, catalog):
    numbers = re.findall(r"\b([0-9]+|seven|fourteen|thirty)\b", q)
    if numbers:
        if len(numbers)!=1:
            raise HTTPException(422,"Choose one forecast period.")
        days = window(int({"seven":7,"fourteen":14,"thirty":30}.get(numbers[0],numbers[0])))
    matches = []
    for key, name in catalog.items():
        short = name.split(" (")[0].lower()
        if re.search(r"\b"+re.escape(short)+r"\b",q):
            matches.append(key)
    if len(matches)>1 or (q and not matches and not re.search(
            r"\b(shortages?|priority|risk|preparedness|overview|critical|readiness)\b",q)):
        raise HTTPException(422,"Ask about one catalog supply or regional risk over 7, 14 or 30 days.")
    available = bool(re.search(r"\b(available|availability|surplus|enough|covered|in stock)\b",q))
    return days, matches[0] if matches else None, available


def assess(db, params, facility=None):
    catalog = dict(db.execute(text("SELECT id,name FROM medicines")).all())
    days, medicine, available = interpret(*params,catalog)
    groups = {}
    for r in observations(db,None):
        if not complete(r) or (medicine and medicine!=r.id):
            continue
        daily = trained(tuple(r.usage))[0]
        need = ceil(daily*days-1e-9)
        gap = max(0,ceil(need-r.available))
        group = groups.setdefault(r.facility_id,[])
        group.append(dict(medicine=r.id,name=r.name,unit=r.unit,gap=gap,
                          share=gap/max(need,1),cover=float(r.available)/daily if daily else None))
    rows = []
    for site, items in groups.items():
        top = min(items,key=lambda i:(-i["share"],i["cover"] if i["cover"] is not None else float("inf")))
        missing = sum(i["gap"]>0 for i in items)
        row = dict(id=site,short=missing,total=len(items),priority=round(100*top["share"],1))
        if facility is None or site==facility:
            row["picks"]=[{k:i[k] for k in ("medicine","name","unit","gap")}
                          for i in sorted(items,key=lambda x:-x["share"]) if i["gap"]]
        rows.append(row)
    rows.sort(key=lambda r:(-r["priority"],-r["short"],r["id"]))
    safe = sum(not r["short"] for r in rows)
    return dict(days=days,scope=catalog.get(medicine,"All supplies"),rows=rows,
                available=available,safe=safe,score=round(100*safe/len(rows),1) if rows else None)


def history(db, site):
    return db.execute(text("""
        SELECT d.plan,d.created,m.name,d.horizon,d.gap,d.outstanding,d.residual,
               (SELECT json_agg(json_build_object('id',t.id,'status',t.status,'units',t.units,
                       'approved',EXISTS(SELECT 1 FROM transfer_events e
                            WHERE e.transfer_id=t.id AND e.status='approved')) ORDER BY t.id)
                FROM transfers t WHERE t.plan_id=d.plan AND t.recipient=d.facility) AS legs
        FROM decisions d JOIN medicines m ON m.id=d.medicine
        WHERE d.facility=:site ORDER BY d.created DESC LIMIT 30
    """),dict(site=site)).mappings().all()
