from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from budget_app.db import SessionLocal, init_db
from budget_app.routers import accounts, analytics, categories, debts, recurring, transactions
from budget_app.services.recurring_service import process_due_recurring_rules

STATIC_DIR = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        process_due_recurring_rules(db)
    finally:
        db.close()
    yield


app = FastAPI(title="Личный бюджет", lifespan=lifespan)

app.include_router(accounts.router)
app.include_router(categories.router)
app.include_router(transactions.router)
app.include_router(recurring.router)
app.include_router(analytics.router)
app.include_router(debts.router)

if (STATIC_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")


@app.get("/{full_path:path}")
async def spa(full_path: str):
    index = STATIC_DIR / "index.html"
    if index.exists():
        return FileResponse(index)
    return {
        "detail": (
            "Фронтенд не собран. Выполните `npm run build` в каталоге frontend/, "
            "либо запустите frontend отдельно в режиме разработки (npm run dev)."
        )
    }
