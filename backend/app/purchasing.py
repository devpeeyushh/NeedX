"""Local procurement records. Approval never contacts a vendor."""
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from app.access import audit
from app.live import publish
from app.lots import Batch
from app.staff import authorize, current, require_header, transaction
from app.stock import Quantity, record

router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Supplier(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=100)
    contact: str = Field(min_length=2, max_length=150)
    lead: int = Field(strict=True, ge=0, le=365)
    active: bool = True


class Order(Quantity):
    supplier: int = Field(strict=True, gt=0, le=9223372036854775807)
    cost: Decimal = Field(ge=0, max_digits=14, decimal_places=2)


def changed(db, user, action, reference):
    audit(db, user["id"], action, reference)
    publish(db, "purchasing", [user["facility_id"]], action=action)
    return {"id": reference}


@router.get("/purchasing")
def overview(user=Depends(current), db=Depends(transaction)):
    params = dict(f=user["facility_id"])
    vendors = db.execute(text("""
        SELECT id,name,contact,lead,active FROM suppliers WHERE facility_id=:f ORDER BY name
    """), params)
    orders = db.execute(text("""
        SELECT p.id,p.medicine_id,m.name,m.unit,s.name AS supplier,p.status,p.units,p.cost,
               p.cost*p.units AS total,p.created,p.expected,p.received,p.movement,
               p.status='ordered' AND p.expected<stock_day() AS overdue
        FROM purchases p JOIN suppliers s ON p.supplier=s.id JOIN medicines m ON m.id=p.medicine_id
        WHERE p.facility_id=:f ORDER BY p.id DESC
    """), params)
    return dict(suppliers=[dict(r) for r in vendors.mappings()], orders=[dict(r) for r in orders.mappings()])


@router.post("/suppliers", status_code=201)
def create_supplier(body: Supplier, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    vendor = db.scalar(text("""
        INSERT INTO suppliers(facility_id,name,contact,lead,active) VALUES (:f,:name,:contact,:lead,:active)
        ON CONFLICT DO NOTHING RETURNING id
    """), dict(f=user["facility_id"], **body.model_dump()))
    if not vendor:
        raise HTTPException(409, "Supplier already exists.")
    return changed(db, user, "Supplier created", vendor)


@router.post("/suppliers/{vendor}")
def edit_supplier(vendor: int, body: Supplier, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    if not db.scalar(text("""
        UPDATE suppliers SET contact=:contact,lead=:lead,active=:active
        WHERE id=:id AND facility_id=:f AND name=:name RETURNING id
    """), dict(f=user["facility_id"], id=vendor, **body.model_dump())):
        raise HTTPException(404, "Unknown supplier or changed supplier name.")
    return changed(db, user, "Supplier updated", vendor)


@router.post("/purchases", status_code=201)
def request_order(body: Order, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin", "manager")
    order = db.scalar(text("""
        INSERT INTO purchases(facility_id,supplier,medicine_id,units,cost,request_id)
        SELECT :f,:supplier,:medicine,:units,:cost,:request_id
        FROM suppliers s JOIN inventory i ON i.facility_id=s.facility_id
        WHERE s.id=:supplier AND s.active AND s.facility_id=:f AND i.medicine_id=:medicine
        ON CONFLICT DO NOTHING RETURNING id
    """), dict(f=user["facility_id"], **body.model_dump()))
    if not order:
        raise HTTPException(409, "Order already submitted or supplier or supply unavailable.")
    return changed(db, user, "Purchase requested", order)


@router.post("/purchases/{order}/{action}")
def process(order: int, action: str, batch: Batch | None = None, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin", "manager")
    if action == "approve":
        authorize(user, "admin")
    row = db.execute(text("""
        SELECT p.*,s.active,s.lead FROM purchases p JOIN suppliers s ON s.id=p.supplier
        WHERE p.id=:id AND p.facility_id=:f FOR UPDATE OF p,s
    """), dict(id=order, f=user["facility_id"])).first()
    if not row:
        raise HTTPException(404, "Unknown order.")
    if action == "approve" and row.status == "requested" and row.active:
        db.execute(text("UPDATE purchases SET status='ordered',expected=stock_day()+:lead WHERE id=:id"),
                   dict(id=order, lead=row.lead))
        status = "ordered"
    elif action == "cancel" and row.status in ("requested","ordered"):
        if row.status == "ordered":
            authorize(user, "admin")
        db.execute(text("UPDATE purchases SET status='cancelled' WHERE id=:id"), dict(id=order))
        status = "cancelled"
    elif action == "receive" and row.status == "ordered" and batch:
        batch.cost = row.cost
        receipt = record(db, user, row.medicine_id, row.units, "receipt", f"Purchase #{order}", uuid4(), lot=batch)
        db.execute(text("""
            UPDATE purchases SET status='received',received=now(),movement=:receipt WHERE id=:id
        """), dict(id=order, receipt=receipt["id"]))
        publish(db, "stock", [user["facility_id"]], medicine=row.medicine_id, action="receipt")
        status = "received"
    else:
        raise HTTPException(409, "Check the order status, supplier and batch details.")
    return changed(db, user, "Purchase " + status, order)
