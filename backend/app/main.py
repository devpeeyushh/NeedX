from pathlib import Path
from typing import Literal
from app.briefs import export

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.security import HTTPBearer
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text

from app.db import engine
from app.access import production, throttle
from app.forecast import forecast, priorities, window
from app.live import lifespan, stream
from app.transfers import Strategy, router as transfer_router
from app.planning import plan
from app.stock import router as stock_router
from app import twin
from app.intelligence import assess, question
from app.emergency import scenario, simulate
from app.logistics import router as logistics_router
from app.purchasing import router as purchasing_router
from app.inventory import map_snapshot, network, recommend
from app.readers import digest
from app.staff import router as staff_router

app = FastAPI(title="NeedX synthetic inventory", version="1.1", lifespan=lifespan)
app.websocket("/api/v1/staff/live")(stream)
app.add_middleware(GZipMiddleware, minimum_size=1024)
api = APIRouter(prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def invalid_fields(request: Request, error: RequestValidationError):
    # Validation errors otherwise echo credentials and invitation codes.
    return JSONResponse(status_code=422, content={"detail": "Check the submitted fields."})


@app.middleware("http")
async def private_responses(request, call_next):
    if production() and request.url.path not in ("/health", "/ready") and request.url.scheme != "https":
        return JSONResponse({"detail":"HTTPS required."}, status_code=400)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
    if production() and request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    from sqlalchemy.exc import SQLAlchemyError
    try:
        with engine.connect() as db:
            if db.scalar(text("SELECT EXISTS(SELECT 1 FROM dataset) AND to_regclass('decisions') IS NOT NULL")):
                return {"status":"ready"}
    except SQLAlchemyError:
        pass
    raise HTTPException(503, "Inventory unavailable")


def reader(request: Request, credentials=Depends(HTTPBearer(auto_error=False))):
    if production():
        throttle("read", request.client.host, 1200)
    with engine.begin() as db:
        if not credentials or not db.scalar(text("""
            SELECT 1 FROM readers WHERE token_hash=:digest AND expires_at > now()
        """), {"digest": digest(credentials.credentials)}):
            raise HTTPException(401, "Invalid or expired key", headers={"WWW-Authenticate": "Bearer"})
        if not db.scalar(text("SELECT id FROM dataset")):
            raise HTTPException(503, "Synthetic inventory has not been imported")
        yield db


@api.get("/plan/{facility_id}")
def reader_plan(facility_id: int, medicine: str, units: int = Query(gt=0, le=10_000_000),
                strategy: Strategy = "fewest", db=Depends(reader)):
    return plan(db, facility_id, medicine, units, strategy)


@api.get("/priorities")
def risk_scores(db=Depends(reader)):
    return priorities(db)


@api.get("/forecast/{facility_id}")
def reader_forecast(facility_id: int, horizon=Depends(window), db=Depends(reader)):
    result = forecast(db, facility_id, horizon)
    if not result["items"] and not result["skipped"]:
        raise HTTPException(404, "Unknown facility")
    return result


@api.get("/brief/{kind}")
def daily_report(kind: Literal["pdf","csv"], db=Depends(reader)):
    return export(db,kind)


@api.get("/twin")
def digital_twin(config=Depends(twin.settings), db=Depends(reader)):
    return twin.simulate(db,config)


@api.get("/intelligence")
def intelligence(params=Depends(question), db=Depends(reader)):
    return assess(db,params)


@api.get("/emergency")
def emergency(settings=Depends(scenario), db=Depends(reader)):
    return simulate(db, settings)


@api.get("/map")
def reader_map(db=Depends(reader)):
    return map_snapshot(db)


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
app.include_router(logistics_router)
app.include_router(purchasing_router)
app.include_router(transfer_router)

site = Path(__file__).resolve().parents[2] / "site"
if site.is_dir():
    @app.get("/staff", include_in_schema=False, response_class=HTMLResponse)
    @app.get("/dashboard", include_in_schema=False, response_class=HTMLResponse)
    def workspace():
        shell = (site / "index.html").read_text(encoding="utf-8")
        return shell.replace("<head>", '<head><meta name="needx-staff" content="enabled">')

    app.mount("/", StaticFiles(directory=site, html=True), name="demo")
