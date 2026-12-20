"""Match the offline demo's seven-day forecast and 30-day donor reserve."""
from math import asin, cos, floor, radians, sin, sqrt

from sqlalchemy import text


def balances(db):
    # The primary key lets each lateral query read just the last seven observations.
    return db.execute(text("""
        SELECT i.facility_id, i.medicine_id, m.name, m.unit, i.available AS stock,
               greatest(1, sum(d.units * weights.w) / 20.0) AS demand
        FROM usable_inventory i JOIN medicines m ON m.id = i.medicine_id
        JOIN LATERAL (
            SELECT units, row_number() OVER (ORDER BY day DESC) AS n
            FROM consumption c
            WHERE (c.facility_id, c.medicine_id) = (i.facility_id, i.medicine_id)
            ORDER BY day DESC LIMIT 7
        ) d ON true
        JOIN (VALUES (1,6),(2,4),(3,4),(4,2),(5,2),(6,1),(7,1)) weights(n,w)
          ON weights.n = d.n
        GROUP BY i.facility_id, i.medicine_id, i.available, m.id
        ORDER BY i.facility_id, i.medicine_id
    """)).mappings()


def round_tenth(value):
    return floor(value * 10 + 0.5) / 10


def severity(cover):
    return "critical" if cover <= 3 else "warning" if cover <= 7 else "safe"


def network(db):
    nodes = {r.id: dict(r, full_inventory={}) for r in db.execute(
        text("SELECT f.* FROM facilities f WHERE EXISTS (SELECT 1 FROM consumption c WHERE c.facility_id=f.id) ORDER BY f.id")).mappings()}
    minimum = {}
    alerts = []
    for row in balances(db):
        node = nodes[row.facility_id]
        cover = float(row.stock) / float(row.demand)
        node["full_inventory"][row.name] = {
            "stock": float(row.stock), "unit": row.unit, "days": round_tenth(cover),
            "demand": float(row.demand), "medicine_id": row.medicine_id,
        }
        if cover < minimum.get(row.facility_id, float("inf")):
            minimum[row.facility_id] = cover
            node.update(critical_medicine=row.name, lowest_days_remaining=round_tenth(cover),
                        status=severity(cover))
        if cover <= 7:
            alerts.append({"id": f"{row.facility_id}-{row.medicine_id}",
                           "hospitalId": row.facility_id, "severity": severity(cover),
                           "message": f"{row.name} · {round_tenth(cover):g} days left"})
    return nodes, alerts


def map_snapshot(db, facility=None):
    """Only publish aggregate risk outside the staff member's own hospital."""
    nodes, _ = network(db)
    hospitals = []
    for node in nodes.values():
        item = {key: node[key] for key in ("id", "name", "type", "lat", "status")}
        item["lng"] = node["lon"]
        if facility is None or facility == node["id"]:
            item.update(criticalItem=node["critical_medicine"], daysRemaining=node["lowest_days_remaining"])
        hospitals.append(item)
    routes = db.execute(text("""
        SELECT t.id,t.donor,t.recipient,j.started,j.minutes,j.route,j.km,j.delay,j.stopped,
               j.urgent,j.chilled,j.warning,CASE WHEN NOT :reader THEN v.label END AS vehicle
        FROM transfers t LEFT JOIN journeys j ON j.transfer=t.id
        LEFT JOIN fleet v ON v.id=j.vehicle WHERE t.status='dispatched'
        AND (:reader OR :facility IN (donor, recipient)) ORDER BY t.id
    """), {"reader": facility is None, "facility": facility or 0}).mappings()
    trips = [dict(r) for r in routes if r.donor in nodes and r.recipient in nodes]
    return {"hospitals": hospitals, "routes": [[r["donor"], r["recipient"]] for r in trips],
            "journeys": trips, "server_time": db.scalar(text("SELECT clock_timestamp()"))}


def distance(a, b):
    lat = radians(a["lat"] - b["lat"])
    lon = radians(a["lon"] - b["lon"])
    k = cos(radians(a["lat"])) * cos(radians(b["lat"]))
    return 12742 * asin(sqrt(sin(lat/2)**2 + k * sin(lon/2)**2))


def recommend(nodes, facility):
    target = nodes[facility]
    item = target["critical_medicine"]
    units = floor(target["full_inventory"][item]["demand"] * 14)
    donors = []
    if target["status"] != "safe":
        for donor in sorted(nodes.values(), key=lambda d: distance(target, d)):
            stock = donor["full_inventory"][item]
            if donor["id"] != facility and stock["stock"] - units >= stock["demand"] * 30:
                donors.append({"donor_id": donor["id"], "donor_name": donor["name"],
                               "distance_km": round_tenth(distance(target, donor)),
                               "recommended_transfer_units": units})
            if len(donors) == 3:
                break
    return {"medicine_needed": item, "best_interventions": donors}
