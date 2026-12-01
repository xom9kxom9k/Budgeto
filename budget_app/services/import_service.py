"""Импорт операций из Excel (.xlsx).

Ожидаемые колонки (заголовки на русском, регистр и лишние пробелы не важны):

  Дата | Тип | Сумма | Счёт | Счёт назначения | Категория | Заметка

Тип: Доход / Расход / Перевод (также принимаются income / expense / transfer).
Счета сопоставляются по названию без учёта регистра. Для категорий также
учитываются написание через «е»/«ё» и распространённые окончания множественного числа.

Поддерживаются книги с несколькими листами: сервис сам находит лист, в котором
есть таблица операций. Также поддерживается выгрузка приложения «Финансы» с
отдельными листами «Расходы», «Доходы» и «Переводы».
"""

from __future__ import annotations

import datetime as dt
import io
import math
import re
from functools import cache
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app.models import Account, Category, CategoryKind, Transaction, TransactionType
from budget_app.schemas import MIN_OPERATION_AMOUNT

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
REQUIRED_IMPORT_FIELDS = ("date", "type", "amount", "account")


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
        return abs(float(value)) if math.isfinite(value) else None
    text = _norm(value).replace(" ", "").replace("\u00a0", "").replace(",", ".")
    text = re.sub(r"[^\d.\-]", "", text)
    if not text or text in {".", "-", "-."}:
        return None
    try:
        amount = abs(float(text))
        return amount if math.isfinite(amount) else None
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


def _category_key(name: str) -> str:
    return re.sub(r"\s*[-‐‑–—]\s*", "-", _norm_key(name).replace("ё", "е"))


def _is_plural_of(plural: str, singular: str) -> bool:
    if len(singular) < 3 or not re.fullmatch(r"[а-я]+", singular) or not re.fullmatch(r"[а-я]+", plural):
        return False
    for ending, plural_ending in (
        ("ый", "ые"), ("ий", "ие"), ("ой", "ые"),
        ("ая", "ые"), ("яя", "ие"), ("ое", "ые"), ("ее", "ие"),
        ("я", "и"), ("ь", "и"), ("й", "и"), ("о", "а"), ("е", "я"),
    ):
        if singular.endswith(ending) and plural == singular[:-len(ending)] + plural_ending:
            return True
    stem = singular[:-1] if singular.endswith("а") else singular
    if stem[-1] in "бвгджзклмнпрстфхцчшщ":
        ending = "и" if stem[-1] in "гкхжчшщ" else "ы"
        return plural == stem + ending
    return False


def _same_category_form(left: str, right: str) -> bool:
    words_left = left.replace("-", " ").split()
    words_right = right.replace("-", " ").split()
    if len(words_left) != len(words_right):
        return False
    return all(
        a == b or _is_plural_of(a, b) or _is_plural_of(b, a)
        for a, b in zip(words_left, words_right)
    )


def _category_lookup(db: Session):
    categories = db.scalars(select(Category).where(Category.archived.is_(False))).all()
    by_kind = {
        kind: [(category, _category_key(category.name)) for category in categories if category.kind == kind]
        for kind in CategoryKind
    }

    @cache
    def lookup(name: str, tx_type: TransactionType | None) -> Category | None:
        if not name or tx_type not in (TransactionType.expense, TransactionType.income):
            return None
        candidates = by_kind[CategoryKind(tx_type.value)]
        raw_key = _norm_key(name)
        key = _category_key(name)
        for matches in (
            lambda category, _: _norm_key(category.name) == raw_key,
            lambda _, candidate: candidate == key,
            lambda _, candidate: _same_category_form(candidate, key),
        ):
            found = [category for category, candidate in candidates if matches(category, candidate)]
            if found:
                return found[0] if len(found) == 1 else None
        return None

    return lookup


def _finance_header_columns(
    header: tuple[Any, ...], aliases: dict[str, tuple[str, ...]]
) -> dict[str, int]:
    columns: dict[str, int] = {}
    for idx, cell in enumerate(header):
        key = _norm_key(cell)
        for field, names in aliases.items():
            if key in names and field not in columns:
                columns[field] = idx
                break
    return columns


def _is_finance_export(wb) -> bool:
    """Определяет экспорт приложения «Финансы» по именам листов и заголовкам."""
    for ws in wb.worksheets:
        if _norm_key(ws.title) not in {"расходы", "доходы", "переводы"}:
            continue
        for row in ws.iter_rows(min_row=1, max_row=5, values_only=True):
            if "дата и время" in {_norm_key(cell) for cell in row}:
                return True
    return False


def _parse_finance_export(wb, db: Session) -> dict[str, Any]:
    """Разбирает трёхлистовую выгрузку мобильного приложения «Финансы»."""
    sheet_configs = {
        "расходы": {
            "type": TransactionType.expense,
            "aliases": {
                "date": ("дата и время",),
                "category": ("категория",),
                "account": ("счет", "счёт"),
                "amount": ("сумма в валюте учета",),
                "currency": ("валюта учета", "валюта учёта"),
                "note": ("комментарий",),
                "tags": ("теги",),
            },
            "required": ("date", "category", "account", "amount"),
        },
        "доходы": {
            "type": TransactionType.income,
            "aliases": {
                "date": ("дата и время",),
                "category": ("категория",),
                "account": ("счет", "счёт"),
                "amount": ("сумма в валюте учета",),
                "currency": ("валюта учета", "валюта учёта"),
                "note": ("комментарий",),
                "tags": ("теги",),
            },
            "required": ("date", "category", "account", "amount"),
        },
        "переводы": {
            "type": TransactionType.transfer,
            "aliases": {
                "date": ("дата и время",),
                "account": ("исходящий счет", "исходящий счёт"),
                "to_account": ("входящий счет", "входящий счёт"),
                "amount": ("сумма в исходящей валюте счета", "сумма в исходящей валюте счёта"),
                "from_currency": ("валюта исходящего счета", "валюта исходящего счёта"),
                "to_currency": ("валюта входящего счета", "валюта входящего счёта"),
                "note": ("комментарий",),
            },
            "required": ("date", "account", "to_account", "amount"),
        },
    }
    accounts = {
        _norm_key(a.name): a
        for a in db.scalars(select(Account).where(Account.archived.is_(False), Account.currency == "RUB"))
    }
    find_category = _category_lookup(db)

    preview: list[dict[str, Any]] = []
    found_sheets = 0
    for ws in wb.worksheets:
        config = sheet_configs.get(_norm_key(ws.title))
        if not config:
            continue

        header_row = None
        columns: dict[str, int] = {}
        for row_number, row in enumerate(
            ws.iter_rows(min_row=1, max_row=10, values_only=True), start=1
        ):
            candidate = _finance_header_columns(row, config["aliases"])
            if all(field in candidate for field in config["required"]):
                header_row = row_number
                columns = candidate
                break
        if header_row is None:
            continue
        found_sheets += 1

        for row_number, row in enumerate(
            ws.iter_rows(min_row=header_row + 1, values_only=True), start=header_row + 1
        ):
            if row is None or all(cell is None or str(cell).strip() == "" for cell in row):
                continue

            def cell(field: str) -> Any:
                idx = columns.get(field)
                return row[idx] if idx is not None and idx < len(row) else None

            errors: list[str] = []
            tx_type = config["type"]
            date_value = _parse_date(cell("date"))
            if date_value is None:
                errors.append("Некорректная дата")
            amount = _parse_amount(cell("amount"))
            if amount is None or amount < MIN_OPERATION_AMOUNT:
                errors.append("Минимальная сумма операции — 1 ₽")
            currencies = [_norm_key(cell(field)) for field in ("currency", "from_currency", "to_currency")]
            unsupported_currency = any(code not in {"", "rub", "₽", "руб", "руб."} for code in currencies)
            if unsupported_currency:
                errors.append("Поддерживаются только рублёвые операции")

            account_name = _norm(cell("account"))
            account = _lookup_account(accounts, account_name) if account_name else None
            if not account_name:
                errors.append("Не указан счёт")
            elif account is None:
                errors.append(f"Счёт «{account_name}» не найден")

            to_account_name = _norm(cell("to_account"))
            to_account = _lookup_account(accounts, to_account_name) if to_account_name else None
            category_name = _norm(cell("category"))
            note_parts = [_norm(cell("note")), _norm(cell("tags"))]
            note = " · ".join(part for part in note_parts if part) or None
            category = find_category(category_name, tx_type)

            if tx_type == TransactionType.transfer:
                if to_account is None:
                    errors.append(
                        "Счёт назначения не найден"
                        if to_account_name
                        else "Для перевода нужен счёт назначения"
                    )
                elif account and account.id == to_account.id:
                    errors.append("Счета перевода должны различаться")
            elif category_name:
                if category is None:
                    errors.append(f"Уточните категорию «{category_name}»")

            preview.append(
                {
                    "row": row_number,
                    "date": date_value.isoformat() if date_value else None,
                    "type": tx_type.value,
                    "amount": round(amount, 2) if amount is not None and amount >= MIN_OPERATION_AMOUNT else amount,
                    "account_id": account.id if account else None,
                    "account_name": account.name if account else (account_name or None),
                    "to_account_id": to_account.id if to_account else None,
                    "to_account_name": to_account.name if to_account else (to_account_name or None),
                    "category_id": category.id if category else None,
                    "category_name": category.name if category else (category_name or None),
                    "source_category_name": category_name or None,
                    "note": note,
                    "valid": len(errors) == 0,
                    "unsupported_currency": unsupported_currency,
                    "errors": errors,
                }
            )

    if not found_sheets:
        raise ValueError("Не найдены листы с операциями из приложения «Финансы»")
    valid_count = sum(1 for item in preview if item["valid"])
    return {
        "total": len(preview),
        "valid": valid_count,
        "invalid": len(preview) - valid_count,
        "rows": preview,
    }


def _find_transactions_sheet(wb) -> tuple[Any, dict[str, int], int]:
    """Возвращает лист, колонки и номер строки с заголовками операций."""
    for ws in wb.worksheets:
        for row_number, row in enumerate(
            ws.iter_rows(min_row=1, max_row=30, values_only=True), start=1
        ):
            columns = _map_headers(row)
            if all(field in columns for field in REQUIRED_IMPORT_FIELDS):
                return ws, columns, row_number

    labels = {
        "date": "Дата",
        "type": "Тип",
        "amount": "Сумма",
        "account": "Счёт",
    }
    raise ValueError(
        "Не найден лист с таблицей операций. Нужны колонки: "
        + ", ".join(labels[field] for field in REQUIRED_IMPORT_FIELDS)
    )


def parse_xlsx(content: bytes, db: Session) -> dict[str, Any]:
    try:
        # В некоторых выгрузках «Финансы» XML-размер листа содержит только A1,
        # хотя данные есть во всех столбцах. Потоковый режим openpyxl доверяет
        # этому размеру и теряет поля, поэтому читаем книгу целиком.
        wb = load_workbook(io.BytesIO(content), data_only=True, read_only=False)
    except Exception as exc:  # noqa: BLE001
        raise ValueError(f"Не удалось прочитать Excel-файл: {exc}") from exc

    if _is_finance_export(wb):
        return _parse_finance_export(wb, db)

    ws, columns, header_row = _find_transactions_sheet(wb)
    rows_iter = ws.iter_rows(min_row=header_row + 1, values_only=True)

    accounts = {
        _norm_key(a.name): a
        for a in db.scalars(select(Account).where(Account.archived.is_(False), Account.currency == "RUB"))
    }
    find_category = _category_lookup(db)

    preview: list[dict[str, Any]] = []
    for row_number, row in enumerate(rows_iter, start=header_row + 1):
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
        if amount is None or amount < MIN_OPERATION_AMOUNT:
            errors.append("Минимальная сумма операции — 1 ₽")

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

        category = find_category(category_name, tx_type)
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
            if category_name and tx_type is not None and category is None:
                errors.append(f"Уточните категорию «{category_name}»")

        preview.append(
            {
                "row": row_number,
                "date": date_value.isoformat() if date_value else None,
                "type": tx_type.value if tx_type else None,
                "amount": round(amount, 2) if amount is not None and amount >= MIN_OPERATION_AMOUNT else amount,
                "account_id": account.id if account else None,
                "account_name": account.name if account else (account_name or None),
                "to_account_id": to_account.id if to_account else None,
                "to_account_name": to_account.name if to_account else (to_account_name or None),
                "category_id": category.id if category else None,
                "category_name": category.name if category else (category_name or None),
                "source_category_name": category_name or None,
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
    categories: dict[tuple[str, CategoryKind], Category] = {}
    if any(item.get("new_category_name") for item in items):
        for category in db.scalars(select(Category).where(Category.archived.is_(False)).order_by(Category.id)):
            categories.setdefault((_category_key(category.name), category.kind), category)

    created: list[Transaction] = []
    for item in items:
        tx_type = TransactionType(item["type"])
        category_id = item.get("category_id")
        new_category_name = item.get("new_category_name")
        if new_category_name:
            kind = CategoryKind(tx_type.value)
            key = (_category_key(new_category_name), kind)
            category = categories.get(key)
            if category is None:
                category = Category(name=_norm(new_category_name), kind=kind)
                db.add(category)
                db.flush([category])
                categories[key] = category
            category_id = category.id
        tx = Transaction(
            date=dt.date.fromisoformat(item["date"]),
            type=tx_type,
            amount=float(item["amount"]),
            account_id=int(item["account_id"]),
            to_account_id=int(item["to_account_id"]) if tx_type == TransactionType.transfer else None,
            category_id=category_id if tx_type != TransactionType.transfer else None,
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
