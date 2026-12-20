"""Read-only regional drills based on synthetic demand and available stock."""
from math import ceil
from typing import Literal

from fastapi import HTTPException, Query
from sqlalchemy import text

from app.inventory import distance, round_tenth
from app.logistics import corridors
from app.planning import supplies, surplus
from app.prediction import trained


def scenario(event: Literal["Flood", "Epidemic", "Mass casualty"],
             center: int = Query(gt=0, le=2147483647),
             radius: int = Query(ge=5, le=100),
             factor: int = Query(ge=2, le=10)):
    return event, center, radius, factor


def simulate(db, settings):
    event, center, radius, factor = settings
    medicine = {"Flood":"MED_39", "Epidemic":"MED_30", "Mass casualty":"MED_40"}[event]
    name, unit = db.execute(text("SELECT name,unit FROM medicines WHERE id=:m"),dict(m=medicine)).one()
    sites = {r.id:r for r in supplies(db, medicine) if r.usage and len(r.usage)==90 and r.span==89}
    if center not in sites:
        raise HTTPException(422, "Choose a hospital with complete history.")
    # Count open requests as planned coverage so the drill won't suggest them twice.
    planned = dict(db.execute(text("""
        SELECT site,sum(units) FROM (
            SELECT recipient AS site,units FROM transfers WHERE medicine_id=:m
            AND status IN ('pending','approved','dispatched')
            UNION ALL SELECT facility_id,units FROM purchases WHERE medicine_id=:m
            AND status IN ('requested','ordered')
        ) commitments GROUP BY site
    """),dict(m=medicine)).all())
    return dict(medicine=medicine,name=name,unit=unit,**allocate(sites,planned,center,radius,factor))


def allocate(sites, planned, center, radius, factor):
    capacity, affected, routes = {}, [], []
    for site in sites.values():
        km = distance(sites[center]._mapping,site._mapping)
        if km > radius:
            capacity[site.id] = surplus(site)
            continue
        # supplies returns newest first. Training requires chronological samples.
        daily = trained(tuple(reversed(site.usage)))[0]
        baseline = ceil(daily*7)
        demand = ceil(daily*7*factor)
        gap = max(0,ceil(demand-site.available-planned.get(site.id,0)))
        affected.append(dict(id=site.id,extra=demand-baseline,gap=gap,remaining=gap,
                             pressure=gap/max(1,demand)))
    pool = sum(capacity.values())
    affected.sort(key=lambda a:(-a["pressure"],-a["gap"],a["id"]))
    for a in affected:
        target = sites[a["id"]]
        options = sorted((distance(target._mapping,sites[i]._mapping),i)
                         for i,c in capacity.items() if c)
        for km, donor in options:
            if not a["remaining"]:
                break
            units = min(capacity[donor],a["remaining"])
            capacity[donor] -= units
            a["remaining"] -= units
            minutes = min(c["minutes"] for c in corridors(km,False))
            routes.append(dict(donor=donor,recipient=target.id,units=units,
                               km=round_tenth(km),minutes=minutes))
        del a["pressure"]
    used = pool-sum(capacity.values())
    return dict(affected=affected,routes=routes,allocated=used,
                extra=sum(a["extra"] for a in affected),
                remaining=sum(a["remaining"] for a in affected),
                covered=sum(bool(a["gap"]) and not a["remaining"] for a in affected),
                utilization=round_tenth(100*used/pool) if pool else 0,
                first=min((r["minutes"] for r in routes),default=None))
