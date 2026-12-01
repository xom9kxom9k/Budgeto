from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Budget, Category, RecurringRule, Transaction

router = APIRouter(prefix="/api/categories", tags=["categories"])


def _to_out(cat: Category) -> schemas.CategoryOut:
    return schemas.CategoryOut.model_validate(
        {
            **cat.__dict__,
            "monthly_limit": float(cat.budget.monthly_limit) if cat.budget else None,
        }
    )


@router.get("", response_model=list[schemas.CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    categories = db.execute(select(Category).order_by(Category.kind, Category.name)).scalars().all()
    return [_to_out(c) for c in categories]


@router.post("", response_model=schemas.CategoryOut, status_code=201)
def create_category(payload: schemas.CategoryCreate, db: Session = Depends(get_db)):
    category = Category(**payload.model_dump())
    db.add(category)
    db.commit()
    db.refresh(category)
    return _to_out(category)


@router.patch("/{category_id}", response_model=schemas.CategoryOut)
def update_category(category_id: int, payload: schemas.CategoryUpdate, db: Session = Depends(get_db)):
    category = db.get(Category, category_id)
    if not category:
        raise HTTPException(404, "Категория не найдена")
    changes = payload.model_dump(exclude_unset=True)
    if "name" in changes and changes["name"] is None:
        raise HTTPException(422, "Название категории не может быть пустым")
    if "archived" in changes and changes["archived"] is None:
        raise HTTPException(422, "Статус архива не может быть пустым")
    for field, value in changes.items():
        setattr(category, field, value)
    db.commit()
    db.refresh(category)
    return _to_out(category)


@router.delete("/{category_id}", status_code=204)
def delete_category(category_id: int, db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    category = db.get(Category, category_id)
    if not category:
        raise HTTPException(404, "Категория не найдена")
    has_rule = db.execute(
        select(RecurringRule.id).where(RecurringRule.category_id == category_id).limit(1)
    ).first()
    if has_rule:
        raise HTTPException(
            400, "Нельзя удалить категорию, пока её использует регулярное правило. Категорию можно архивировать."
        )
    in_use = db.execute(select(Transaction).where(Transaction.category_id == category_id)).first()
    if in_use:
        raise HTTPException(400, "Нельзя удалить категорию с операциями — сначала архивируйте её")
    db.delete(category)
    db.commit()


@router.put("/{category_id}/budget", response_model=schemas.CategoryOut)
def set_budget(category_id: int, monthly_limit: float, db: Session = Depends(get_db)):
    category = db.get(Category, category_id)
    if not category:
        raise HTTPException(404, "Категория не найдена")
    if monthly_limit <= 0:
        if category.budget:
            db.delete(category.budget)
            db.commit()
        db.refresh(category)
        return _to_out(category)

    if category.budget:
        category.budget.monthly_limit = monthly_limit
    else:
        db.add(Budget(category_id=category_id, monthly_limit=monthly_limit))
    db.commit()
    db.refresh(category)
    return _to_out(category)
