from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Category, Frequency, RecurringRule, TransactionType
from budget_app.routers.accounts import require_ruble_account
from budget_app.services.recurring_service import monthly_run_date

router = APIRouter(prefix="/api/recurring", tags=["recurring"])


def _to_out(rule: RecurringRule) -> schemas.RecurringRuleOut:
    return schemas.RecurringRuleOut.model_validate(
        {
            **rule.__dict__,
            "account_name": rule.account.name if rule.account else None,
            "category_name": rule.category.name if rule.category else None,
        }
    )


@router.get("", response_model=list[schemas.RecurringRuleOut])
def list_rules(db: Session = Depends(get_db)):
    rules = db.execute(select(RecurringRule).order_by(RecurringRule.next_run_date)).scalars().all()
    return [_to_out(r) for r in rules]


@router.post("", response_model=schemas.RecurringRuleOut, status_code=201)
def create_rule(payload: schemas.RecurringRuleCreate, db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    require_ruble_account(db, payload.account_id)
    if payload.type == TransactionType.transfer:
        if not payload.to_account_id:
            raise HTTPException(400, "Для перевода нужен счёт назначения")
        if payload.to_account_id == payload.account_id:
            raise HTTPException(400, "Счета перевода должны различаться")
        require_ruble_account(db, payload.to_account_id, "Счёт назначения не найден")
    if payload.category_id is not None and not db.get(Category, payload.category_id):
        raise HTTPException(400, "Категория не найдена")

    next_run = payload.start_date
    if payload.frequency == Frequency.monthly:
        next_run = monthly_run_date(payload.start_date, payload.monthly_day)
        if next_run < payload.start_date:
            next_run = monthly_run_date(payload.start_date, payload.monthly_day, payload.interval)
    rule = RecurringRule(**payload.model_dump(), next_run_date=next_run)
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return _to_out(rule)


@router.patch("/{rule_id}", response_model=schemas.RecurringRuleOut)
def update_rule(rule_id: int, payload: schemas.RecurringRuleUpdate, db: Session = Depends(get_db)):
    rule = db.get(RecurringRule, rule_id)
    if not rule:
        raise HTTPException(404, "Правило не найдено")
    if "amount" in payload.model_fields_set and payload.amount is None:
        raise HTTPException(422, "Сумма не может быть пустой")
    if "active" in payload.model_fields_set and payload.active is None:
        raise HTTPException(422, "Статус правила не может быть пустым")
    if payload.active and rule.interval < 1:
        raise HTTPException(400, "Правило содержит некорректный интервал — создайте новое правило")
    if payload.active:
        amount = payload.amount if payload.amount is not None else rule.amount
        if amount < schemas.MIN_OPERATION_AMOUNT:
            raise HTTPException(400, "Минимальная сумма операции — 1 ₽")
        require_ruble_account(db, rule.account_id)
        if rule.type == TransactionType.transfer:
            if not rule.to_account_id or rule.to_account_id == rule.account_id:
                raise HTTPException(400, "Укажите отдельный счёт назначения для перевода")
            require_ruble_account(db, rule.to_account_id, "Счёт назначения не найден")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(rule, field, value)
    db.commit()
    db.refresh(rule)
    return _to_out(rule)


@router.delete("/{rule_id}", status_code=204)
def delete_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.get(RecurringRule, rule_id)
    if not rule:
        raise HTTPException(404, "Правило не найдено")
    db.delete(rule)
    db.commit()
