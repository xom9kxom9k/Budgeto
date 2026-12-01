from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Debt, DebtPayment

router = APIRouter(prefix="/api/debts", tags=["debts"])


def _to_out(debt: Debt) -> schemas.DebtOut:
    paid = round(float(sum(payment.amount for payment in debt.payments)), 2)
    remaining = max(0.0, round(float(debt.original_amount) - paid, 2))
    return schemas.DebtOut.model_validate(
        {
            **debt.__dict__,
            "paid_amount": paid,
            "remaining_amount": remaining,
            "is_closed": remaining == 0,
        }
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
    debt = Debt(**payload.model_dump())
    db.add(debt)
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
    remaining = _to_out(debt).remaining_amount
    if payload.amount > remaining:
        raise HTTPException(400, f"Сумма больше остатка по долгу ({remaining:.2f})")
    payment = DebtPayment(
        debt_id=debt.id,
        date=payload.date,
        amount=payload.amount,
        note=payload.note,
    )
    db.add(payment)
    db.commit()
    db.refresh(debt)
    return _to_out(debt)
