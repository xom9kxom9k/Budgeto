from __future__ import annotations

import datetime as dt
import enum

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from budget_app.db import Base


class AccountType(str, enum.Enum):
    cash = "cash"
    card = "card"
    deposit = "deposit"
    investment = "investment"
    other = "other"


class CategoryKind(str, enum.Enum):
    income = "income"
    expense = "expense"


class TransactionType(str, enum.Enum):
    income = "income"
    expense = "expense"
    transfer = "transfer"


class Frequency(str, enum.Enum):
    daily = "daily"
    weekly = "weekly"
    monthly = "monthly"
    yearly = "yearly"


class DebtKind(str, enum.Enum):
    receivable = "receivable"  # нам должны
    payable = "payable"  # мы должны


class CounterpartyType(str, enum.Enum):
    person = "person"
    organization = "organization"


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[AccountType] = mapped_column(Enum(AccountType), default=AccountType.cash)
    currency: Mapped[str] = mapped_column(String(8), default="RUB")
    initial_balance: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    archived: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction", foreign_keys="Transaction.account_id", back_populates="account"
    )


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[CategoryKind] = mapped_column(Enum(CategoryKind))
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    icon: Mapped[str | None] = mapped_column(String(32), nullable=True)
    archived: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    budget: Mapped["Budget | None"] = relationship(
        "Budget", back_populates="category", uselist=False, cascade="all, delete-orphan"
    )


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True)
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    type: Mapped[TransactionType] = mapped_column(Enum(TransactionType))
    amount: Mapped[float] = mapped_column(Numeric(14, 2))
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    to_account_id: Mapped[int | None] = mapped_column(ForeignKey("accounts.id"), nullable=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    recurring_rule_id: Mapped[int | None] = mapped_column(
        ForeignKey("recurring_rules.id"), nullable=True
    )
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    account: Mapped["Account"] = relationship(
        "Account", foreign_keys=[account_id], back_populates="transactions"
    )
    to_account: Mapped["Account | None"] = relationship("Account", foreign_keys=[to_account_id])
    category: Mapped["Category | None"] = relationship("Category")


class RecurringRule(Base):
    __tablename__ = "recurring_rules"

    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[TransactionType] = mapped_column(Enum(TransactionType))
    amount: Mapped[float] = mapped_column(Numeric(14, 2))
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    to_account_id: Mapped[int | None] = mapped_column(ForeignKey("accounts.id"), nullable=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    frequency: Mapped[Frequency] = mapped_column(Enum(Frequency))
    interval: Mapped[int] = mapped_column(default=1)
    start_date: Mapped[dt.date] = mapped_column(Date)
    next_run_date: Mapped[dt.date] = mapped_column(Date)
    end_date: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    account: Mapped["Account"] = relationship("Account", foreign_keys=[account_id])
    to_account: Mapped["Account | None"] = relationship("Account", foreign_keys=[to_account_id])
    category: Mapped["Category | None"] = relationship("Category")


class Budget(Base):
    __tablename__ = "budgets"

    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), unique=True)
    monthly_limit: Mapped[float] = mapped_column(Numeric(14, 2))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    category: Mapped["Category"] = relationship("Category", back_populates="budget")


class Debt(Base):
    """Долг как отдельная позиция капитала.

    Движения средств, связанные с выдачей и погашением, сохраняются обычными
    операциями; это позволяет не смешивать долг со статьями доходов/расходов.
    """

    __tablename__ = "debts"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[DebtKind] = mapped_column(Enum(DebtKind))
    counterparty_type: Mapped[CounterpartyType] = mapped_column(Enum(CounterpartyType))
    counterparty_name: Mapped[str] = mapped_column(String(160))
    original_amount: Mapped[float] = mapped_column(Numeric(14, 2))
    started_on: Mapped[dt.date] = mapped_column(Date, index=True)
    due_date: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    payments: Mapped[list["DebtPayment"]] = relationship(
        back_populates="debt", cascade="all, delete-orphan", order_by="DebtPayment.date"
    )


class DebtPayment(Base):
    __tablename__ = "debt_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    debt_id: Mapped[int] = mapped_column(ForeignKey("debts.id"), index=True)
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(Numeric(14, 2))
    account_id: Mapped[int | None] = mapped_column(ForeignKey("accounts.id"), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    debt: Mapped["Debt"] = relationship(back_populates="payments")
    account: Mapped["Account | None"] = relationship(foreign_keys=[account_id])
