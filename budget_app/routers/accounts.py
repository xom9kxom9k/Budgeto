from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from sqlalchemy import or_

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Account, Transaction
from budget_app.services.analytics_service import get_account_balances

router = APIRouter(prefix="/api/accounts", tags=["accounts"])


@router.get("", response_model=list[schemas.AccountOut])
def list_accounts(db: Session = Depends(get_db)):
    accounts = db.execute(select(Account).order_by(Account.created_at)).scalars().all()
    balances = get_account_balances(db)
    return [
        schemas.AccountOut.model_validate(
            {**acc.__dict__, "balance": balances.get(acc.id, 0.0)}
        )
        for acc in accounts
    ]


@router.post("", response_model=schemas.AccountOut, status_code=201)
def create_account(payload: schemas.AccountCreate, db: Session = Depends(get_db)):
    account = Account(**payload.model_dump())
    db.add(account)
    db.commit()
    db.refresh(account)
    return schemas.AccountOut.model_validate({**account.__dict__, "balance": account.initial_balance})


@router.patch("/{account_id}", response_model=schemas.AccountOut)
def update_account(account_id: int, payload: schemas.AccountUpdate, db: Session = Depends(get_db)):
    account = db.get(Account, account_id)
    if not account:
        raise HTTPException(404, "Счёт не найден")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(account, field, value)
    db.commit()
    db.refresh(account)
    balances = get_account_balances(db)
    return schemas.AccountOut.model_validate(
        {**account.__dict__, "balance": balances.get(account.id, 0.0)}
    )


@router.delete("/{account_id}", status_code=204)
def delete_account(account_id: int, db: Session = Depends(get_db)):
    account = db.get(Account, account_id)
    if not account:
        raise HTTPException(404, "Счёт не найден")
    has_tx = db.execute(
        select(Transaction).where(
            or_(Transaction.account_id == account_id, Transaction.to_account_id == account_id)
        )
    ).first()
    if has_tx:
        raise HTTPException(400, "Нельзя удалить счёт с операциями — сначала архивируйте его")
    db.delete(account)
    db.commit()
