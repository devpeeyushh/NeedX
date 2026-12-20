"""Frozen, read-only regional projections. Each path starts with the same balances."""
from math import ceil, floor

from fastapi import HTTPException, Query
from sqlalchemy import text

from app.forecast import window
from app.inventory import distance
from app.planning import supplies
from app.prediction import trained


def settings(center: int = Query(gt=0, le=2147483647),
             medicine: str = Query(min_length=1, max_length=40),
             horizon: int = 14, demand: int = Query(300, ge=100, le=1000),
             stock: int = Query(100, ge=0, le=300),
             arrival: int = Query(4, ge=1, le=30),
             delivery: int = Query(1000, ge=0, le=10000000)):
    if arrival > window(horizon):
        raise HTTPException(422, "Arrival must fall within the simulation.")
    return dict(center=center,medicine=medicine,horizon=horizon,demand=demand,
                stock=stock,arrival=arrival,delivery=delivery)


def run(initial, rates, neighbors, center, horizon, demand, stock, arrival, delivery):
    balance = initial.copy()
    balance[center] = floor(balance[center]*stock/100)
    frames = []
    unmet = short_days = shifted = last_gap = 0
    for day in range(horizon+1):
        if day == arrival:
            balance[center] += delivery
        # Round cumulative demand, keeping small daily rates from being inflated.
        gaps = {}
        for site, rate in rates.items():
            daily = rate*(demand/100 if site==center else 1)
            need = ceil(day*daily-1e-9)-ceil((day-1)*daily-1e-9) if day else 0
            used = min(balance[site],need)
            balance[site] -= used
            if need>used:
                gaps[site] = need-used
        # Local demand takes precedence. Redirect unmet demand to two nearby sites.
        # Their depleted buffers carry the pressure into subsequent days.
        routes = []
        short_days += len(gaps)
        if center in gaps:
            last_gap = day
        for source, gap in sorted(gaps.items(), key=lambda g:(-g[1],g[0])):
            for target in neighbors[source]:
                take = min(balance[target],gap)
                if take:
                    routes.append([source,target,take])
                    shifted += take
                    balance[target] -= take
                    gap -= take
                if not gap:
                    break
            unmet += gap
        low = [i for i,b in balance.items() if i not in gaps and
               b < 3*rates[i]*(demand/100 if i==center else 1)]
        frames.append(dict(short=list(gaps),low=low,routes=routes,unmet=unmet,
                           shortDays=short_days,shifted=shifted))
    return dict(frames=frames,recovery=last_gap+1 if 0<last_gap<horizon else None,
                disrupted=bool(last_gap))


def simulate(db, config):
    catalog = [dict(r) for r in db.execute(text("SELECT id,name,unit FROM medicines ORDER BY name")).mappings()]
    sites = {r.id:r for r in supplies(db,config["medicine"])
             if r.usage and len(r.usage)==90 and r.span==89}
    if config["center"] not in sites:
        raise HTTPException(422,"Choose a supply and hospital with 90 days of usage.")
    initial = {i:floor(r.available) for i,r in sites.items()}
    rates = {i:trained(tuple(reversed(r.usage)))[0] for i,r in sites.items()}
    neighbors = {i:sorted((j for j in sites if i!=j),
                         key=lambda j:(distance(sites[i]._mapping,sites[j]._mapping),j))[:2]
                 for i in sites}
    args = initial,rates,neighbors,config["center"],config["horizon"]
    surge = config["demand"],config["stock"]
    return dict(config=config,catalog=catalog,sites=list(sites),
                at=db.scalar(text("SELECT clock_timestamp()")),
                paths=[run(*args,100,100,0,0),run(*args,*surge,0,0),
                       run(*args,*surge,config["arrival"],config["delivery"])])
