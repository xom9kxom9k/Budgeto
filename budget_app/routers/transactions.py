from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from budget_app import schemas
from budget_app.db import get_db
from budget_app.models import Category, Transaction, TransactionType
from budget_app.routers.accounts import require_ruble_account
from budget_app.services import import_service

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


def _to_out(tx: Transaction) -> schemas.TransactionOut:
    return schemas.TransactionOut.model_validate(
        {
            **tx.__dict__,
            "account_name": tx.account.name if tx.account else None,
            "to_account_name": tx.to_account.name if tx.to_account else None,
            "category_name": tx.category.name if tx.category else None,
        }
    )


@router.get("", response_model=list[schemas.TransactionOut])
def list_transactions(
    db: Session = Depends(get_db),
    date_from: dt.date | None = None,
    date_to: dt.date | None = None,
    account_id: int | None = None,
    category_id: int | None = None,
    type: TransactionType | None = None,
    limit: int = Query(default=200, le=2000),
    offset: int = 0,
):
    stmt = select(Transaction).order_by(Transaction.date.desc(), Transaction.id.desc())
    if date_from:
        stmt = stmt.where(Transaction.date >= date_from)
    if date_to:
        stmt = stmt.where(Transaction.date <= date_to)
    if account_id:
        stmt = stmt.where(Transaction.account_id == account_id)
    if category_id:
        stmt = stmt.where(Transaction.category_id == category_id)
    if type:
        stmt = stmt.where(Transaction.type == type)
    stmt = stmt.limit(limit).offset(offset)
    transactions = db.execute(stmt).scalars().all()
    return [_to_out(t) for t in transactions]


def _validate_refs(payload, db: Session) -> None:
    require_ruble_account(db, payload.account_id)
    if payload.type == TransactionType.transfer:
        if not payload.to_account_id:
            raise HTTPException(400, "Для перевода нужен счёт назначения")
        if payload.to_account_id == payload.account_id:
            raise HTTPException(400, "Счета перевода должны различаться")
        require_ruble_account(db, payload.to_account_id, "Счёт назначения не найден")
        payload.category_id = None
    else:
        payload.to_account_id = None
    if payload.category_id is not None:
        category = db.get(Category, payload.category_id)
        if not category:
            raise HTTPException(400, "Категория не найдена")
        if category.kind.value != payload.type.value:
            raise HTTPException(400, "Категория не подходит для типа операции")


@router.get("/import/template")
def import_template():
    content = import_service.build_template()
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="budget_import_template.xlsx"'},
    )


@router.post("/import/preview", response_model=schemas.ImportPreviewOut)
async def import_preview(file: UploadFile = File(...), db: Session = Depends(get_db)):
    filename = (file.filename or "").lower()
    if not filename.endswith((".xlsx", ".xlsm")):
        raise HTTPException(400, "Нужен файл Excel в формате .xlsx")
    content = await file.read()
    if not content:
        raise HTTPException(400, "Файл пуст")
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(400, "Файл слишком большой (максимум 8 МБ)")
    try:
        return import_service.parse_xlsx(content, db)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/import", response_model=schemas.ImportConfirmOut, status_code=201)
def import_confirm(payload: schemas.ImportConfirmRequest, db: Session = Depends(get_db)):
    if any(item.new_category_name is not None for item in payload.items):
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    for item in payload.items:
        if item.new_category_name is not None and (
            item.type == TransactionType.transfer or item.category_id is not None
        ):
            raise HTTPException(
                400, "Новую категорию можно указать только для дохода или расхода без выбранной категории"
            )
        _validate_refs(item, db)

    created = import_service.create_from_import(
        db,
        [item.model_dump(mode="json") for item in payload.items],
    )
    return schemas.ImportConfirmOut(
        created=len(created),
        transactions=[_to_out(tx) for tx in created],
    )


@router.post("", response_model=schemas.TransactionOut, status_code=201)
def create_transaction(payload: schemas.TransactionCreate, db: Session = Depends(get_db)):
    _validate_refs(payload, db)
    tx = Transaction(**payload.model_dump())
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return _to_out(tx)


@router.patch("/{tx_id}", response_model=schemas.TransactionOut)
def update_transaction(tx_id: int, payload: schemas.TransactionUpdate, db: Session = Depends(get_db)):
    tx = db.get(Transaction, tx_id)
    if not tx:
        raise HTTPException(404, "Операция не найдена")
    changes = payload.model_dump(exclude_unset=True)
    if "amount" in changes and changes["amount"] is None:
        raise HTTPException(422, "Сумма не может быть пустой")
    data = {field: getattr(tx, field) for field in schemas.TransactionBase.model_fields}
    data.update(changes)
    try:
        validated = schemas.TransactionBase.model_validate(data)
    except ValidationError as exc:
        raise HTTPException(422, jsonable_encoder(exc.errors(include_context=False))) from exc
    _validate_refs(validated, db)
    fields = validated.model_dump(exclude={"amount"} if "amount" not in changes else None)
    for field, value in fields.items():
        setattr(tx, field, value)
    db.commit()
    db.refresh(tx)
    return _to_out(tx)


@router.delete("", status_code=204)
def delete_all_transactions(payload: schemas.TransactionDeleteAllRequest, db: Session = Depends(get_db)):
    if payload.confirmation != "УДАЛИТЬ ВСЕ ОПЕРАЦИИ":
        raise HTTPException(400, "Фраза подтверждения не совпадает")
    db.execute(delete(Transaction))
    db.commit()


@router.delete("/{tx_id}", status_code=204)
def delete_transaction(tx_id: int, db: Session = Depends(get_db)):
    tx = db.get(Transaction, tx_id)
    if not tx:
        raise HTTPException(404, "Операция не найдена")
    db.delete(tx)
    db.commit()
