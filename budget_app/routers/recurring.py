from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Account, Category, RecurringRule, TransactionType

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
    if not db.get(Account, payload.account_id):
        raise HTTPException(400, "Счёт не найден")
    if payload.type == TransactionType.transfer and not payload.to_account_id:
        raise HTTPException(400, "Для перевода нужен счёт назначения")
    if payload.category_id and not db.get(Category, payload.category_id):
        raise HTTPException(400, "Категория не найдена")

    rule = RecurringRule(**payload.model_dump(), next_run_date=payload.start_date)
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return _to_out(rule)


@router.patch("/{rule_id}", response_model=schemas.RecurringRuleOut)
def update_rule(rule_id: int, payload: schemas.RecurringRuleUpdate, db: Session = Depends(get_db)):
    rule = db.get(RecurringRule, rule_id)
    if not rule:
        raise HTTPException(404, "Правило не найдено")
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
