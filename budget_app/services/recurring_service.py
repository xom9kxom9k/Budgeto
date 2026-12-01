"""Генерация транзакций из регулярных правил (зарплата, подписки и т.п.)."""

from __future__ import annotations

import datetime as dt
import logging
from calendar import monthrange

from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app.models import Account, Frequency, RecurringRule, Transaction, TransactionType
from budget_app.schemas import MIN_OPERATION_AMOUNT

logger = logging.getLogger(__name__)


def advance_date(
    date: dt.date, frequency: Frequency, interval: int, monthly_day: int | None = None
) -> dt.date:
    if interval < 1:
        raise ValueError("Интервал должен быть не меньше 1")
    if frequency == Frequency.daily:
        return date + dt.timedelta(days=interval)
    if frequency == Frequency.weekly:
        return date + dt.timedelta(weeks=interval)
    if frequency == Frequency.monthly:
        return monthly_run_date(date, monthly_day, interval)
    if frequency == Frequency.yearly:
        return monthly_run_date(date, date.day, interval * 12)
    raise ValueError(f"Неизвестная периодичность: {frequency}")


def monthly_run_date(date: dt.date, day: int | None, months: int = 0) -> dt.date:
    total = date.month - 1 + months
    year = date.year + total // 12
    month = total % 12 + 1
    last_day = monthrange(year, month)[1]
    return dt.date(year, month, min(day, last_day) if day is not None else last_day)


def process_due_recurring_rules(db: Session, today: dt.date | None = None) -> int:
    """Создаёт транзакции для всех правил, у которых наступил срок.

    Вызывается при каждом старте приложения, чтобы пропущенные (пока
    программа не запускалась) операции всё равно появились в истории.
    Возвращает количество созданных транзакций.
    """
    today = today or dt.date.today()
    created = 0
    changed = False

    rules = db.execute(select(RecurringRule).where(RecurringRule.active.is_(True))).scalars().all()
    for rule in rules:
        account = db.get(Account, rule.account_id)
        valid_accounts = account is not None and account.currency == "RUB"
        if rule.type == TransactionType.transfer:
            destination = db.get(Account, rule.to_account_id) if rule.to_account_id is not None else None
            valid_accounts = (
                valid_accounts
                and destination is not None
                and rule.to_account_id != rule.account_id
                and destination.currency == "RUB"
            )
        if rule.interval < 1 or rule.amount < MIN_OPERATION_AMOUNT or not valid_accounts:
            rule.active = False
            changed = True
            logger.warning("Регулярное правило %s отключено: проверьте интервал, сумму и счета", rule.id)
            continue
        while rule.next_run_date <= today:
            if rule.end_date and rule.next_run_date > rule.end_date:
                rule.active = False
                changed = True
                break

            db.add(
                Transaction(
                    date=rule.next_run_date,
                    type=rule.type,
                    amount=rule.amount,
                    account_id=rule.account_id,
                    to_account_id=rule.to_account_id,
                    category_id=rule.category_id,
                    note=rule.note,
                    recurring_rule_id=rule.id,
                )
            )
            created += 1
            rule.next_run_date = advance_date(
                rule.next_run_date, rule.frequency, rule.interval, rule.monthly_day
            )

            if rule.end_date and rule.next_run_date > rule.end_date:
                rule.active = False
                break

    if created or changed:
        db.commit()
    return created
