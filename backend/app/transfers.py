from typing import Literal
from uuid import uuid4, uuid5

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.forecast import forecast
from app.staff import authorize, current, require_header, transaction
from app.stock import Quantity, record
from app.logistics import Handover, depart, arrive
from app.live import publish
from app.access import audit
from app.planning import plan, supplies, surplus

router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class RequestStock(Quantity):
    donor: int = Field(strict=True, gt=0)


# State, acting hospital, next state and eligible roles.
rules = {
    "approve": ({"pending"}, "donor", "approved", ("admin",)),
    "reject": ({"pending"}, "donor", "rejected", ("admin",)),
    "cancel": ({"pending", "approved"}, "recipient", "cancelled", ("admin", "manager")),
    "dispatch": ({"approved"}, "donor", "dispatched", ("admin", "manager")),
    "receive": ({"dispatched"}, "recipient", "received", ("admin", "manager")),
}


@router.get("/hospitals")
def hospitals(user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("SELECT id,name FROM facilities WHERE id<>:id ORDER BY name"),
                      {"id": user["facility_id"]})
    return [dict(r) for r in rows.mappings()]


@router.get("/transfers")
def transfers(user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("""
        SELECT t.id,t.plan_id, EXISTS(SELECT 1 FROM journeys WHERE transfer=t.id AND vehicle IS NOT NULL) AS managed,t.recipient,t.donor,t.units,t.status,m.name,m.unit,
               a.name AS sender,b.name AS receiver,
               (SELECT json_agg(json_build_object('status',e.status,'at',e.recorded_at)
                                ORDER BY e.recorded_at)
                FROM transfer_events e WHERE e.transfer_id=t.id) AS history
        FROM transfers t JOIN medicines m ON m.id=t.medicine_id
        JOIN facilities a ON t.donor=a.id JOIN facilities b ON t.recipient=b.id
        WHERE :id IN (t.donor,t.recipient) ORDER BY t.id DESC
    """), {"id": user["facility_id"]})
    result = []
    for row in rows.mappings():
        actions = [action for action, (states, side, _, roles) in rules.items()
                   if row.status in states and row[side] == user["facility_id"]
                   and user["role"] in roles]
        result.append(dict(row, actions=actions))
    return result


def event(db, transfer, status, actor):
    db.execute(text("""
        INSERT INTO transfer_events (transfer_id,status,actor) VALUES (:id,:status,:actor)
    """), {"id": transfer, "status": status, "actor": actor})
    parties = db.execute(text("SELECT donor,recipient FROM transfers WHERE id=:id"),
                         {"id": transfer}).one()
    audit(db, actor, "Transfer " + status, transfer)
    publish(db, "transfer", list(parties), transfer=transfer, status=status)
    return {"id": transfer, "status": status}


Strategy = Literal["fewest", "nearest"]


class Leg(BaseModel):
    donor: int = Field(gt=0, strict=True)
    units: int = Field(gt=0, strict=True)


class PlanRequest(Quantity):
    recommendation: Literal[7,14,30] | None = None
    strategy: Strategy
    legs: list[Leg] = Field(min_length=1, max_length=3)


@router.get("/plan")
def preview(medicine: str, units: int = Query(gt=0, le=10_000_000),
            strategy: Strategy = "fewest", user=Depends(current), db=Depends(transaction)):
    authorize(user, "manager", "admin")
    return plan(db, user["facility_id"], medicine, units, strategy)


@router.post("/plans", status_code=201)
def submit_plan(body: PlanRequest, user=Depends(current), db=Depends(transaction)):
    authorize(user, "manager", "admin")
    recipient = user["facility_id"]
    # Serialize overlapping plans and stock edits in a consistent facility order.
    db.execute(text("""
        SELECT facility_id FROM inventory WHERE medicine_id=:medicine
        AND facility_id=ANY(:ids) ORDER BY facility_id FOR UPDATE
    """), dict(medicine=body.medicine, ids=[recipient, *(leg.donor for leg in body.legs)])).all()
    current_plan = plan(db, recipient, body.medicine, body.units, body.strategy)
    expected = [(leg["donor"], leg["units"]) for leg in current_plan["legs"]]
    if expected != [(leg.donor, leg.units) for leg in body.legs]:
        raise HTTPException(409, "Availability changed. Review the updated plan.")
    if body.recommendation:
        items = forecast(db,recipient,body.recommendation)["items"]
        gap = next((i["adaptive"]["gap"] for i in items if i["id"]==body.medicine),None)
        if gap != body.units:
            raise HTTPException(409,"The forecast changed. Recalculate the recommendation.")
        db.execute(text("""
            INSERT INTO decisions(plan,facility,actor,medicine,horizon,gap,outstanding,residual)
            VALUES (:id,:site,:actor,:medicine,:days,:gap,:open,:residual)
        """),dict(id=body.request_id,site=recipient,actor=user["id"],medicine=body.medicine,
                  days=body.recommendation,gap=gap,open=gap-current_plan["needed"],
                  residual=current_plan["remaining"]))
    created = []
    for index, leg in enumerate(body.legs):
        transfer = db.scalar(text("""
            INSERT INTO transfers (donor,recipient,medicine_id,units,request_id,plan_id)
            VALUES (:donor,:recipient,:medicine,:units,:request_id,:plan)
            ON CONFLICT (request_id) DO NOTHING RETURNING id
        """), dict(donor=leg.donor, recipient=recipient, medicine=body.medicine,
                   units=leg.units, plan=body.request_id, request_id=uuid5(body.request_id, str(index))))
        if transfer is None:
            raise HTTPException(409, "Plan already submitted.")
        created.append(event(db, transfer, "pending", user["id"]))
    return created


@router.post("/transfers", status_code=201)
def request_stock(body: RequestStock, user=Depends(current), db=Depends(transaction)):
    authorize(user, "manager", "admin")
    if user["facility_id"] == body.donor:
        raise HTTPException(422, "Select a different hospital.")
    transfer = db.scalar(text("""
        INSERT INTO transfers (donor,recipient,medicine_id,units,request_id)
        SELECT :donor,:recipient,:medicine,:units,:request_id
        WHERE EXISTS (SELECT 1 FROM inventory WHERE facility_id=:donor AND medicine_id=:medicine)
        ON CONFLICT (request_id) DO NOTHING RETURNING id
    """), dict(body.model_dump(), recipient=user["facility_id"]))
    if not transfer:
        raise HTTPException(409, "Request already recorded or supply unavailable.")
    return event(db, transfer, "pending", user["id"])


@router.post("/transfers/{transfer}/{action}")
def change(transfer: int, action: str, body: Handover | None = None, user=Depends(current), db=Depends(transaction)):
    row = db.execute(text("""
        SELECT * FROM transfers WHERE id=:id AND :facility IN (donor,recipient) FOR UPDATE
    """), {"id": transfer, "facility": user["facility_id"]}).mappings().first()
    if not row or action not in rules:
        raise HTTPException(404, "Unknown transfer or action.")
    states, side, status, roles = rules[action]
    authorize(user, *roles)
    if user["facility_id"] != row[side]:
        raise HTTPException(403, "This step belongs to the other hospital.")
    if row.status not in states:
        raise HTTPException(409, "Transfer has changed. Refresh the list.")
    if action == "approve" or (action == "cancel" and row.status == "approved"):
        if action == "approve":
            db.execute(text("""
                SELECT facility_id FROM inventory WHERE facility_id=:id AND medicine_id=:medicine
                FOR UPDATE
            """), dict(id=row.donor, medicine=row.medicine_id))
            if not db.scalar(text("""
                SELECT available>=:qty FROM usable_inventory WHERE facility_id=:donor AND medicine_id=:medicine
            """), dict(donor=row.donor, medicine=row.medicine_id, qty=row.units)):
                raise HTTPException(409, "Insufficient unexpired stock.")
            if row.plan_id and surplus(supplies(db, row.medicine_id, row.donor)[0]) < row.units:
                raise HTTPException(409, "Approval would breach the 30-day donor reserve.")
        delta = row.units if action == "approve" else -row.units
        changed = db.execute(text("""
            UPDATE inventory SET reserved=reserved+:delta
            WHERE facility_id=:donor AND medicine_id=:medicine
            AND reserved+:delta BETWEEN 0 AND stock
        """), {"donor": row.donor, "medicine": row.medicine_id, "delta": delta})
        if not changed.rowcount:
            raise HTTPException(409, "Insufficient available stock to reserve this transfer.")
    if action in ("dispatch", "receive"):
        outgoing = action == "dispatch"
        if outgoing:
            depart(db, row, body or Handover())
        else:
            arrive(db, row, body or Handover(), user["id"])
        record(db, user, row.medicine_id, -row.units if outgoing else row.units,
               "dispatch" if outgoing else "delivery", f"Transfer #{transfer}",
               uuid4(), release=row.units if outgoing else 0, transfer=transfer)
    db.execute(text("UPDATE transfers SET status=:status WHERE id=:id"),
               {"id": transfer, "status": status})
    return event(db, transfer, status, user["id"])
