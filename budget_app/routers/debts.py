from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Account, Debt, DebtKind, DebtPayment, Transaction, TransactionType

router = APIRouter(prefix="/api/debts", tags=["debts"])


def _paid(debt: Debt, as_of: dt.date | None = None) -> float:
    return round(
        sum(
            float(payment.amount)
            for payment in debt.payments
            if as_of is None or payment.date <= as_of
        ),
        2,
    )


def _to_out(debt: Debt) -> schemas.DebtOut:
    paid = _paid(debt)
    remaining = max(0.0, round(float(debt.original_amount) - paid, 2))
    return schemas.DebtOut.model_validate(
        {
            **debt.__dict__,
            "paid_amount": paid,
            "remaining_amount": remaining,
            "is_closed": remaining == 0,
        }
    )


def _validate_account(account_id: int | None, record_on_account: bool, db: Session) -> Account | None:
    if not record_on_account:
        return None
    if not account_id:
        raise HTTPException(400, "Выберите счёт для движения денег")
    account = db.get(Account, account_id)
    if not account:
        raise HTTPException(400, "Счёт не найден")
    return account


def _cash_transaction(
    debt: Debt,
    account: Account,
    amount: float,
    date: dt.date,
    note: str | None,
    *,
    is_payment: bool,
) -> Transaction:
    """Создаёт кассовую часть операции по долгу.

    Выдача долга и погашение нашего кредита — расход; получение денег от
    должника и выдача кредита нам — доход. В сумме с изменением долга капитал
    остаётся неизменным.
    """

    is_income = (
        (debt.kind == DebtKind.payable and not is_payment)
        or (debt.kind == DebtKind.receivable and is_payment)
    )
    text = note or (
        f"{'Погашение' if is_payment else 'Оформление'}: {debt.counterparty_name}"
    )
    return Transaction(
        date=date,
        type=TransactionType.income if is_income else TransactionType.expense,
        amount=amount,
        account_id=account.id,
        note=text,
    )


@router.get("", response_model=list[schemas.DebtOut])
def list_debts(db: Session = Depends(get_db)):
    debts = (
        db.execute(
            select(Debt)
            .options(selectinload(Debt.payments))
            .order_by(Debt.started_on.desc(), Debt.id.desc())
        )
        .scalars()
        .all()
    )
    return [_to_out(debt) for debt in debts]


@router.post("", response_model=schemas.DebtOut, status_code=201)
def create_debt(payload: schemas.DebtCreate, db: Session = Depends(get_db)):
    if payload.due_date and payload.due_date < payload.started_on:
        raise HTTPException(400, "Срок возврата не может быть раньше даты начала")
    account = _validate_account(payload.account_id, payload.record_on_account, db)
    data = payload.model_dump(exclude={"account_id", "record_on_account"})
    debt = Debt(**data)
    db.add(debt)
    if account:
        db.add(
            _cash_transaction(
                debt,
                account,
                payload.original_amount,
                payload.started_on,
                payload.note,
                is_payment=False,
            )
        )
    db.commit()
    db.refresh(debt)
    return _to_out(debt)


@router.delete("/{debt_id}", status_code=204)
def delete_debt(debt_id: int, db: Session = Depends(get_db)):
    debt = db.get(Debt, debt_id)
    if not debt:
        raise HTTPException(404, "Долг не найден")
    db.delete(debt)
    db.commit()


@router.get("/{debt_id}/payments", response_model=list[schemas.DebtPaymentOut])
def list_payments(debt_id: int, db: Session = Depends(get_db)):
    if not db.get(Debt, debt_id):
        raise HTTPException(404, "Долг не найден")
    payments = (
        db.execute(
            select(DebtPayment)
            .options(selectinload(DebtPayment.account))
            .where(DebtPayment.debt_id == debt_id)
            .order_by(DebtPayment.date.desc(), DebtPayment.id.desc())
        )
        .scalars()
        .all()
    )
    return [
        schemas.DebtPaymentOut.model_validate(
            {**payment.__dict__, "account_name": payment.account.name if payment.account else None}
        )
        for payment in payments
    ]


@router.post("/{debt_id}/payments", response_model=schemas.DebtOut, status_code=201)
def create_payment(
    debt_id: int, payload: schemas.DebtPaymentCreate, db: Session = Depends(get_db)
):
    debt = (
        db.execute(
            select(Debt).options(selectinload(Debt.payments)).where(Debt.id == debt_id)
        )
        .scalars()
        .first()
    )
    if not debt:
        raise HTTPException(404, "Долг не найден")
    remaining = max(0.0, float(debt.original_amount) - _paid(debt))
    if payload.amount > remaining:
        raise HTTPException(400, f"Сумма больше остатка по долгу ({remaining:.2f})")
    account = _validate_account(payload.account_id, payload.record_on_account, db)
    payment = DebtPayment(
        debt_id=debt.id,
        date=payload.date,
        amount=payload.amount,
        account_id=payload.account_id,
        note=payload.note,
    )
    db.add(payment)
    if account:
        db.add(
            _cash_transaction(
                debt, account, payload.amount, payload.date, payload.note, is_payment=True
            )
        )
    db.commit()
    db.refresh(debt)
    return _to_out(debt)
