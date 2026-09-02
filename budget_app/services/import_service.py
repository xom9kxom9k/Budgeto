"""Импорт операций из Excel (.xlsx).

Ожидаемые колонки (заголовки на русском, регистр и лишние пробелы не важны):

  Дата | Тип | Сумма | Счёт | Счёт назначения | Категория | Заметка

Тип: Доход / Расход / Перевод (также принимаются income / expense / transfer).
Счета и категории сопоставляются по названию без учёта регистра.
"""

from __future__ import annotations

import datetime as dt
import io
import re
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app.models import Account, Category, Transaction, TransactionType

HEADER_ALIASES: dict[str, tuple[str, ...]] = {
    "date": ("дата", "date", "день"),
    "type": ("тип", "type", "вид"),
    "amount": ("сумма", "amount", "сумма операции"),
    "account": ("счёт", "счет", "account", "счёт списания", "счет списания"),
    "to_account": (
        "счёт назначения",
        "счет назначения",
        "счёт пополнения",
        "счет пополнения",
        "to_account",
        "куда",
    ),
    "category": ("категория", "category"),
    "note": ("заметка", "note", "комментарий", "описание", "назначение"),
}

TYPE_ALIASES: dict[str, TransactionType] = {
    "доход": TransactionType.income,
    "income": TransactionType.income,
    "расход": TransactionType.expense,
    "expense": TransactionType.expense,
    "перевод": TransactionType.transfer,
    "transfer": TransactionType.transfer,
}


def _norm(value: Any) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", " ", str(value)).strip()


def _norm_key(value: Any) -> str:
    return _norm(value).casefold()


def _parse_date(value: Any) -> dt.date | None:
    if value is None or value == "":
        return None
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    text = _norm(value)
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return dt.datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _parse_amount(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return abs(float(value))
    text = _norm(value).replace(" ", "").replace("\u00a0", "").replace(",", ".")
    text = re.sub(r"[^\d.\-]", "", text)
    if not text or text in {".", "-", "-."}:
        return None
    try:
        return abs(float(text))
    except ValueError:
        return None


def _map_headers(header_row: tuple[Any, ...]) -> dict[str, int]:
    mapping: dict[str, int] = {}
    for idx, cell in enumerate(header_row):
        key = _norm_key(cell)
        if not key:
            continue
        for field, aliases in HEADER_ALIASES.items():
            if key in aliases and field not in mapping:
                mapping[field] = idx
                break
    return mapping


def _lookup_account(accounts: dict[str, Account], name: str) -> Account | None:
    return accounts.get(_norm_key(name))


def _lookup_category(
    categories: dict[tuple[str, str], Category],
    name: str,
    kind: str | None,
) -> Category | None:
    if not name:
        return None
    key_name = _norm_key(name)
    if kind:
        exact = categories.get((key_name, kind))
        if exact:
            return exact
    # если kind не подошёл — берём первое совпадение по имени
    for (n, _), cat in categories.items():
        if n == key_name:
            return cat
    return None


def parse_xlsx(content: bytes, db: Session) -> dict[str, Any]:
    try:
        wb = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
    except Exception as exc:  # noqa: BLE001
        raise ValueError(f"Не удалось прочитать Excel-файл: {exc}") from exc

    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    try:
        header = next(rows_iter)
    except StopIteration as exc:
        raise ValueError("Файл пуст") from exc

    columns = _map_headers(header)
    required = ("date", "type", "amount", "account")
    missing = [name for name in required if name not in columns]
    if missing:
        labels = {
            "date": "Дата",
            "type": "Тип",
            "amount": "Сумма",
            "account": "Счёт",
        }
        raise ValueError(
            "В файле не найдены обязательные колонки: "
            + ", ".join(labels[m] for m in missing)
        )

    accounts = {
        _norm_key(a.name): a
        for a in db.execute(select(Account).where(Account.archived.is_(False))).scalars().all()
    }
    categories = {
        (_norm_key(c.name), c.kind.value): c
        for c in db.execute(select(Category).where(Category.archived.is_(False))).scalars().all()
    }

    preview: list[dict[str, Any]] = []
    for row_number, row in enumerate(rows_iter, start=2):
        if row is None or all(cell is None or str(cell).strip() == "" for cell in row):
            continue

        def cell(field: str) -> Any:
            idx = columns.get(field)
            if idx is None or idx >= len(row):
                return None
            return row[idx]

        errors: list[str] = []
        warnings: list[str] = []

        date_value = _parse_date(cell("date"))
        if date_value is None:
            errors.append("Некорректная дата")

        type_raw = _norm_key(cell("type"))
        tx_type = TYPE_ALIASES.get(type_raw)
        if tx_type is None:
            errors.append("Неизвестный тип (нужен Доход / Расход / Перевод)")

        amount = _parse_amount(cell("amount"))
        if amount is None or amount <= 0:
            errors.append("Сумма должна быть больше нуля")

        account_name = _norm(cell("account"))
        account = _lookup_account(accounts, account_name) if account_name else None
        if not account_name:
            errors.append("Не указан счёт")
        elif account is None:
            errors.append(f"Счёт «{account_name}» не найден")

        to_account_name = _norm(cell("to_account"))
        to_account = _lookup_account(accounts, to_account_name) if to_account_name else None
        category_name = _norm(cell("category"))
        note = _norm(cell("note")) or None

        category = None
        if tx_type == TransactionType.transfer:
            if not to_account_name:
                errors.append("Для перевода нужен счёт назначения")
            elif to_account is None:
                errors.append(f"Счёт назначения «{to_account_name}» не найден")
            elif account and to_account and account.id == to_account.id:
                errors.append("Счета перевода должны различаться")
            if category_name:
                warnings.append("Категория для перевода игнорируется")
        else:
            if to_account_name:
                warnings.append("Счёт назначения указан только для переводов")
            if category_name and tx_type is not None:
                category = _lookup_category(categories, category_name, tx_type.value)
                if category is None:
                    errors.append(f"Категория «{category_name}» не найдена")
                elif category.kind.value != tx_type.value:
                    errors.append(
                        f"Категория «{category_name}» не подходит для типа «{tx_type.value}»"
                    )

        preview.append(
            {
                "row": row_number,
                "date": date_value.isoformat() if date_value else None,
                "type": tx_type.value if tx_type else None,
                "amount": round(amount, 2) if amount else None,
                "account_id": account.id if account else None,
                "account_name": account.name if account else (account_name or None),
                "to_account_id": to_account.id if to_account else None,
                "to_account_name": to_account.name if to_account else (to_account_name or None),
                "category_id": category.id if category else None,
                "category_name": category.name if category else (category_name or None),
                "note": note,
                "valid": len(errors) == 0,
                "errors": errors,
                "warnings": warnings,
            }
        )

    valid_count = sum(1 for item in preview if item["valid"])
    return {
        "total": len(preview),
        "valid": valid_count,
        "invalid": len(preview) - valid_count,
        "rows": preview,
    }


def create_from_import(db: Session, items: list[dict[str, Any]]) -> list[Transaction]:
    """Создаёт операции из уже проверенных строк импорта."""
    created: list[Transaction] = []
    for item in items:
        tx_type = TransactionType(item["type"])
        tx = Transaction(
            date=dt.date.fromisoformat(item["date"]),
            type=tx_type,
            amount=float(item["amount"]),
            account_id=int(item["account_id"]),
            to_account_id=int(item["to_account_id"]) if tx_type == TransactionType.transfer else None,
            category_id=int(item["category_id"]) if item.get("category_id") and tx_type != TransactionType.transfer else None,
            note=item.get("note") or None,
        )
        db.add(tx)
        created.append(tx)
    db.commit()
    for tx in created:
        db.refresh(tx)
    return created


def build_template() -> bytes:
    """Шаблон Excel с примерами строк и подсказками."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Операции"

    headers = ["Дата", "Тип", "Сумма", "Счёт", "Счёт назначения", "Категория", "Заметка"]
    header_fill = PatternFill("solid", fgColor="0A84FF")
    header_font = Font(color="FFFFFF", bold=True)

    for col, title in enumerate(headers, start=1):
        cell = ws.cell(1, col, title)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    examples = [
        (dt.date.today().replace(day=1), "Доход", 90000, "Карта", "", "Зарплата", "Аванс"),
        (dt.date.today().replace(day=3), "Расход", 1250.5, "Карта", "", "Еда", "Магазин"),
        (dt.date.today().replace(day=5), "Перевод", 10000, "Карта", "Наличные", "", "Снятие"),
    ]
    for row_idx, row in enumerate(examples, start=2):
        for col_idx, value in enumerate(row, start=1):
            cell = ws.cell(row_idx, col_idx, value)
            if col_idx == 1 and isinstance(value, dt.date):
                cell.number_format = "YYYY-MM-DD"

    widths = [14, 12, 12, 18, 18, 18, 24]
    for idx, width in enumerate(widths, start=1):
        ws.column_dimensions[chr(64 + idx)].width = width

    tip = wb.create_sheet("Подсказка")
    tip["A1"] = "Как заполнять"
    tip["A1"].font = Font(bold=True, size=14)
    tips = [
        "1. Первая строка — заголовки. Их можно не менять.",
        "2. Тип: Доход, Расход или Перевод.",
        "3. Счета и категории должны совпадать с названиями в приложении.",
        "4. Для перевода укажите «Счёт» (откуда) и «Счёт назначения» (куда).",
        "5. Категория для перевода не нужна.",
        "6. Дата: ГГГГ-ММ-ДД или ДД.ММ.ГГГГ.",
        "7. После загрузки откроется превью — можно поправить строки перед сохранением.",
    ]
    for i, line in enumerate(tips, start=3):
        tip[f"A{i}"] = line
    tip.column_dimensions["A"].width = 90

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
