"""Генерация транзакций из регулярных правил (зарплата, подписки и т.п.)."""

from __future__ import annotations

import datetime as dt
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from budget_app.models import Account, Frequency, RecurringRule, Transaction, TransactionType

logger = logging.getLogger(__name__)


def advance_date(date: dt.date, frequency: Frequency, interval: int) -> dt.date:
    if interval < 1:
        raise ValueError("Интервал должен быть не меньше 1")
    if frequency == Frequency.daily:
        return date + dt.timedelta(days=interval)
    if frequency == Frequency.weekly:
        return date + dt.timedelta(weeks=interval)
    if frequency == Frequency.monthly:
        return _add_months(date, interval)
    if frequency == Frequency.yearly:
        return _add_months(date, interval * 12)
    raise ValueError(f"Неизвестная периодичность: {frequency}")


def _add_months(date: dt.date, months: int) -> dt.date:
    total = date.month - 1 + months
    year = date.year + total // 12
    month = total % 12 + 1
    day = min(date.day, _days_in_month(year, month))
    return dt.date(year, month, day)


def _days_in_month(year: int, month: int) -> int:
    if month == 12:
        next_month = dt.date(year + 1, 1, 1)
    else:
        next_month = dt.date(year, month + 1, 1)
    return (next_month - dt.timedelta(days=1)).day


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
        valid_accounts = db.get(Account, rule.account_id) is not None
        if rule.type == TransactionType.transfer:
            valid_accounts = (
                valid_accounts
                and rule.to_account_id is not None
                and rule.to_account_id != rule.account_id
                and db.get(Account, rule.to_account_id) is not None
            )
        if rule.interval < 1 or not valid_accounts:
            rule.active = False
            changed = True
            logger.warning("Регулярное правило %s отключено: некорректный интервал или счёт", rule.id)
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
            rule.next_run_date = advance_date(rule.next_run_date, rule.frequency, rule.interval)

            if rule.end_date and rule.next_run_date > rule.end_date:
                rule.active = False
                break

    if created or changed:
        db.commit()
    return created
