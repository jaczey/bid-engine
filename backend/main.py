from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database.mongodb import connect_db, close_db
from routers import workspaces, rfp, capabilities, historical_bids, reports


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_db()
    yield
    await close_db()


app = FastAPI(
    title="AI Bid & Proposal Response Engine",
    version="1.0.0",
    description="Automated RFP/RFQ/Tender analysis, proposal drafting, and win-probability scoring.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(workspaces.router)
app.include_router(rfp.router)
app.include_router(capabilities.router)
app.include_router(historical_bids.router)
app.include_router(reports.router)


@app.get("/health")
async def health():
    return {"status": "ok"}
