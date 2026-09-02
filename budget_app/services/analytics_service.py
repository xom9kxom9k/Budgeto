"""Вычисления для дашбордов: капитал, доходы/расходы, бюджеты.

Все функции аналитики работают с произвольным периодом [start, end].
Для коротких периодов ряды строятся по дням, для длинных — по месяцам.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app.models import Account, Budget, Category, Debt, DebtKind, Transaction, TransactionType

# Граница, после которой посуточные ряды становятся нечитаемыми
DAILY_GRANULARITY_MAX_DAYS = 62


def _signed_deltas(transactions: list[Transaction]) -> dict[int, float]:
    """Считает суммарное влияние транзакций на баланс каждого счёта."""
    deltas: dict[int, float] = defaultdict(float)
    for tx in transactions:
        amount = float(tx.amount)
        if tx.type == TransactionType.income:
            deltas[tx.account_id] += amount
        elif tx.type == TransactionType.expense:
            deltas[tx.account_id] -= amount
        elif tx.type == TransactionType.transfer:
            deltas[tx.account_id] -= amount
            if tx.to_account_id:
                deltas[tx.to_account_id] += amount
    return deltas


def _capital_delta(tx: Transaction) -> float:
    """Влияние операции на суммарный капитал.

    Переводы между своими счетами капитал не меняют.
    """
    amount = float(tx.amount)
    if tx.type == TransactionType.income:
        return amount
    if tx.type == TransactionType.expense:
        return -amount
    return 0.0


def _shift_month(date: dt.date, months: int) -> dt.date:
    total = date.month - 1 + months
    year = date.year + total // 12
    month = total % 12 + 1
    return dt.date(year, month, 1)


def resolve_granularity(start: dt.date, end: dt.date) -> str:
    return "day" if (end - start).days <= DAILY_GRANULARITY_MAX_DAYS else "month"


def _bucket_starts(start: dt.date, end: dt.date, granularity: str) -> list[dt.date]:
    if granularity == "day":
        return [start + dt.timedelta(days=i) for i in range((end - start).days + 1)]

    buckets = []
    cursor = dt.date(start.year, start.month, 1)
    last = dt.date(end.year, end.month, 1)
    while cursor <= last:
        buckets.append(cursor)
        cursor = _shift_month(cursor, 1)
    return buckets


def _bucket_end(bucket_start: dt.date, granularity: str, period_end: dt.date) -> dt.date:
    if granularity == "day":
        return bucket_start
    return min(_shift_month(bucket_start, 1) - dt.timedelta(days=1), period_end)


def get_account_balances(db: Session) -> dict[int, float]:
    accounts = db.execute(select(Account)).scalars().all()
    transactions = db.execute(select(Transaction)).scalars().all()
    deltas = _signed_deltas(transactions)
    return {acc.id: float(acc.initial_balance) + deltas.get(acc.id, 0.0) for acc in accounts}


def get_debt_position_as_of(db: Session, date: dt.date) -> dict[str, float]:
    """Остатки требований и обязательств на указанную дату."""
    debts = db.execute(select(Debt).where(Debt.started_on <= date)).scalars().all()
    receivables = 0.0
    payables = 0.0
    for debt in debts:
        paid = sum(
            float(payment.amount) for payment in debt.payments if payment.date <= date
        )
        remaining = max(0.0, float(debt.original_amount) - paid)
        if debt.kind == DebtKind.receivable:
            receivables += remaining
        else:
            payables += remaining
    return {"receivables": round(receivables, 2), "payables": round(payables, 2)}


def _scope_delta(position: dict[str, float], capital_scope: str) -> float:
    if capital_scope == "receivables":
        return position["receivables"]
    if capital_scope == "payables":
        return -position["payables"]
    if capital_scope == "all":
        return position["receivables"] - position["payables"]
    return 0.0


def get_net_worth_as_of(db: Session, date: dt.date, capital_scope: str = "none") -> float:
    """Капитал на конец указанной даты."""
    accounts = db.execute(select(Account)).scalars().all()
    base = sum(float(a.initial_balance) for a in accounts)
    transactions = db.execute(select(Transaction).where(Transaction.date <= date)).scalars().all()
    position = get_debt_position_as_of(db, date)
    return round(base + sum(_capital_delta(t) for t in transactions) + _scope_delta(position, capital_scope), 2)


def get_net_worth_history(
    db: Session, start: dt.date, end: dt.date, capital_scope: str = "none"
) -> list[dict]:
    """Капитал на конец каждого интервала внутри периода."""
    granularity = resolve_granularity(start, end)
    accounts = db.execute(select(Account)).scalars().all()
    running = sum(float(a.initial_balance) for a in accounts)

    transactions = db.execute(select(Transaction).order_by(Transaction.date)).scalars().all()
    tx_idx = 0

    result = []
    for bucket_start in _bucket_starts(start, end, granularity):
        boundary = _bucket_end(bucket_start, granularity, end)
        while tx_idx < len(transactions) and transactions[tx_idx].date <= boundary:
            running += _capital_delta(transactions[tx_idx])
            tx_idx += 1
        position = get_debt_position_as_of(db, boundary)
        result.append(
            {
                "date": boundary.isoformat(),
                "net_worth": round(running + _scope_delta(position, capital_scope), 2),
            }
        )
    return result


def get_income_expense_series(db: Session, start: dt.date, end: dt.date) -> list[dict]:
    """Доходы и расходы, сгруппированные по дням или месяцам периода."""
    granularity = resolve_granularity(start, end)
    buckets = _bucket_starts(start, end, granularity)

    totals: dict[dt.date, dict[str, float]] = {b: {"income": 0.0, "expense": 0.0} for b in buckets}

    transactions = db.execute(
        select(Transaction).where(Transaction.date >= start, Transaction.date <= end)
    ).scalars().all()

    for t in transactions:
        key = t.date if granularity == "day" else dt.date(t.date.year, t.date.month, 1)
        bucket = totals.get(key)
        if bucket is None:
            continue
        if t.type == TransactionType.income:
            bucket["income"] += float(t.amount)
        elif t.type == TransactionType.expense:
            bucket["expense"] += float(t.amount)

    return [
        {
            "date": bucket.isoformat(),
            "income": round(values["income"], 2),
            "expense": round(values["expense"], 2),
        }
        for bucket, values in totals.items()
    ]


def get_category_breakdown(
    db: Session, start: dt.date, end: dt.date, kind: TransactionType
) -> list[dict]:
    transactions = db.execute(
        select(Transaction).where(
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.type == kind,
        )
    ).scalars().all()

    totals: dict[int | None, float] = defaultdict(float)
    for t in transactions:
        totals[t.category_id] += float(t.amount)

    categories = {c.id: c for c in db.execute(select(Category)).scalars().all()}

    result = []
    for cat_id, total in totals.items():
        cat = categories.get(cat_id)
        result.append(
            {
                "category_id": cat_id,
                "category_name": cat.name if cat else "Без категории",
                "color": cat.color if cat else "#94a3b8",
                "amount": round(total, 2),
            }
        )
    result.sort(key=lambda x: x["amount"], reverse=True)
    return result


def get_budget_progress(db: Session, month: str) -> list[dict]:
    year, mon = map(int, month.split("-"))
    start = dt.date(year, mon, 1)
    end = _shift_month(start, 1) - dt.timedelta(days=1)

    budgets = db.execute(select(Budget)).scalars().all()
    if not budgets:
        return []

    spent_by_cat: dict[int, float] = defaultdict(float)
    transactions = db.execute(
        select(Transaction).where(
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.type == TransactionType.expense,
            Transaction.category_id.is_not(None),
        )
    ).scalars().all()
    for t in transactions:
        spent_by_cat[t.category_id] += float(t.amount)

    result = []
    for b in budgets:
        result.append(
            {
                "category_id": b.category_id,
                "category_name": b.category.name,
                "color": b.category.color or "#6366f1",
                "limit": float(b.monthly_limit),
                "spent": round(spent_by_cat.get(b.category_id, 0.0), 2),
            }
        )
    result.sort(key=lambda x: x["spent"] / x["limit"] if x["limit"] else 0, reverse=True)
    return result


def get_summary(
    db: Session, start: dt.date, end: dt.date, capital_scope: str = "none"
) -> dict:
    transactions = db.execute(
        select(Transaction).where(Transaction.date >= start, Transaction.date <= end)
    ).scalars().all()

    income = sum(float(t.amount) for t in transactions if t.type == TransactionType.income)
    expense = sum(float(t.amount) for t in transactions if t.type == TransactionType.expense)

    position = get_debt_position_as_of(db, end)
    cash_net_worth = get_net_worth_as_of(db, end)
    net_worth = get_net_worth_as_of(db, end, capital_scope)
    opening_net_worth = get_net_worth_as_of(
        db, start - dt.timedelta(days=1), capital_scope
    )
    savings_rate = ((income - expense) / income * 100) if income else 0.0

    return {
        "date_from": start.isoformat(),
        "date_to": end.isoformat(),
        "granularity": resolve_granularity(start, end),
        "capital_scope": capital_scope,
        "cash_net_worth": cash_net_worth,
        "receivables": position["receivables"],
        "payables": position["payables"],
        "net_worth": net_worth,
        "net_worth_change": round(net_worth - opening_net_worth, 2),
        "income": round(income, 2),
        "expense": round(expense, 2),
        "savings_rate": round(savings_rate, 1),
    }
