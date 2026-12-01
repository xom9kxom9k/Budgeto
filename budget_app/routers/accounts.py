from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Account, DebtPayment, RecurringRule, Transaction
from budget_app.services.analytics_service import get_account_balances

router = APIRouter(prefix="/api/accounts", tags=["accounts"])


def require_ruble_account(db: Session, account_id: int, not_found: str = "Счёт не найден") -> Account:
    account = db.get(Account, account_id)
    if not account:
        raise HTTPException(400, not_found)
    if account.currency != "RUB":
        raise HTTPException(400, "Операции доступны только для рублёвых счетов")
    return account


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
    changes = payload.model_dump(exclude_unset=True)
    data = {field: getattr(account, field) for field in schemas.AccountBase.model_fields}
    data.update({field: value for field, value in changes.items() if field != "archived"})
    try:
        validated = schemas.AccountBase.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(422, jsonable_encoder(exc.errors(include_context=False))) from exc
    if "archived" in changes and changes["archived"] is None:
        raise HTTPException(422, "Статус архива не может быть пустым")
    changes.update(validated.model_dump())
    for field, value in changes.items():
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
    has_rule = db.execute(
        select(RecurringRule.id).where(
            or_(RecurringRule.account_id == account_id, RecurringRule.to_account_id == account_id)
        ).limit(1)
    ).first()
    if has_rule:
        raise HTTPException(400, "Нельзя удалить счёт с регулярными правилами — сначала архивируйте его")
    has_payment = db.execute(
        select(DebtPayment.id).where(DebtPayment.account_id == account_id).limit(1)
    ).first()
    if has_payment:
        raise HTTPException(400, "Нельзя удалить счёт с погашениями долгов — сначала архивируйте его")
    db.delete(account)
    db.commit()
