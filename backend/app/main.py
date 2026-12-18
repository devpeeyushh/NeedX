from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.security import HTTPBearer
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.db import engine
from app.transfers import router as transfer_router
from app.stock import router as stock_router
from app.inventory import network, recommend
from app.readers import digest
from app.staff import router as staff_router

app = FastAPI(title="NeedX synthetic inventory", version="1.0")
app.add_middleware(GZipMiddleware, minimum_size=1024)
api = APIRouter(prefix="/api/v1")


@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health():
    return {"status": "ok"}


def reader(credentials=Depends(HTTPBearer(auto_error=False))):
    with engine.connect() as db:
        if not credentials or not db.scalar(text("""
            SELECT 1 FROM readers WHERE token_hash=:digest AND expires_at > now()
        """), {"digest": digest(credentials.credentials)}):
            raise HTTPException(401, "Invalid or expired key", headers={"WWW-Authenticate": "Bearer"})
        if not db.scalar(text("SELECT id FROM dataset")):
            raise HTTPException(503, "Synthetic inventory has not been imported")
        yield db


@api.get("/network")
def facilities(include_inventory: bool = True, db=Depends(reader)):
    nodes, _ = network(db)
    if not include_inventory:
        for node in nodes.values():
            node.pop("full_inventory")
    return {"nodes": list(nodes.values())}


@api.get("/alerts")
def alerts(db=Depends(reader)):
    return network(db)[1]


@api.get("/recommendations/{facility_id}")
def recommendations(facility_id: int, db=Depends(reader)):
    nodes, _ = network(db)
    if facility_id not in nodes:
        raise HTTPException(404, "Unknown facility")
    return recommend(nodes, facility_id)


@api.get("/history/{facility_id}/{medicine_id}")
def history(facility_id: int, medicine_id: str, db=Depends(reader)):
    rows = db.execute(text("""
        SELECT day, units FROM consumption
        WHERE facility_id=:facility AND medicine_id=:medicine
        ORDER BY day DESC LIMIT 90
    """), {"facility": facility_id, "medicine": medicine_id}).mappings().all()
    if not rows:
        raise HTTPException(404, "Unknown inventory pair")
    return [dict(r) for r in reversed(rows)]


app.include_router(api)
app.include_router(staff_router)
app.include_router(stock_router)
app.include_router(transfer_router)

site = Path(__file__).resolve().parents[2] / "site"
if site.is_dir():
    app.mount("/", StaticFiles(directory=site, html=True), name="demo")
