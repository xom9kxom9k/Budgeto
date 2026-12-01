from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from budget_app.db import get_db
from budget_app.models import Transaction, TransactionType
from budget_app.services import analytics_service

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def get_period(
    date_from: dt.date | None = Query(default=None),
    date_to: dt.date | None = Query(default=None),
) -> tuple[dt.date, dt.date]:
    """Период анализа. По умолчанию — текущий месяц по сегодняшний день."""
    today = dt.date.today()
    start = date_from or dt.date(today.year, today.month, 1)
    end = date_to or today
    if start > end:
        raise HTTPException(400, "Начало периода не может быть позже его окончания")
    return start, end


@router.get("/first-transaction-date")
def first_transaction_date(db: Session = Depends(get_db)) -> dt.date | None:
    return db.scalar(select(func.min(Transaction.date)))


@router.get("/summary")
def summary(db: Session = Depends(get_db), period: tuple = Depends(get_period)):
    start, end = period
    return analytics_service.get_summary(db, start=start, end=end)


@router.get("/net-worth-history")
def net_worth_history(db: Session = Depends(get_db), period: tuple = Depends(get_period)):
    start, end = period
    return analytics_service.get_net_worth_history(db, start=start, end=end)


@router.get("/income-expense")
def income_expense(db: Session = Depends(get_db), period: tuple = Depends(get_period)):
    start, end = period
    return analytics_service.get_income_expense_series(db, start=start, end=end)


@router.get("/category-breakdown")
def category_breakdown(
    db: Session = Depends(get_db),
    period: tuple = Depends(get_period),
    kind: TransactionType = TransactionType.expense,
):
    start, end = period
    return analytics_service.get_category_breakdown(db, start=start, end=end, kind=kind)


@router.get("/budget-progress")
def budget_progress(
    db: Session = Depends(get_db),
    month: str = Query(
        default_factory=lambda: dt.date.today().strftime("%Y-%m"),
        pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$",
    ),
):
    if month.startswith("0000"):
        raise HTTPException(422, "Год должен быть от 0001 до 9999")
    return analytics_service.get_budget_progress(db, month=month)
