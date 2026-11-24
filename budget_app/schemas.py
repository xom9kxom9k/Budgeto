from __future__ import annotations

import datetime as dt
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from budget_app.models import (
    AccountType,
    CategoryKind,
    CounterpartyType,
    DebtKind,
    Frequency,
    TransactionType,
)


CurrencyCode = Annotated[
    str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z]{3}$")
]


class AccountBase(BaseModel):
    name: str
    type: AccountType = AccountType.cash
    currency: str = "RUB"
    initial_balance: float = 0
    color: str | None = None


class AccountCreate(AccountBase):
    currency: CurrencyCode = "RUB"


class AccountUpdate(BaseModel):
    name: str | None = None
    type: AccountType | None = None
    currency: CurrencyCode | None = None
    initial_balance: float | None = None
    color: str | None = None
    archived: bool | None = None


class AccountOut(AccountBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    archived: bool
    balance: float = 0


class CategoryBase(BaseModel):
    name: str
    kind: CategoryKind
    color: str | None = None
    icon: str | None = None


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: str | None = None
    color: str | None = None
    icon: str | None = None
    archived: bool | None = None


class CategoryOut(CategoryBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    archived: bool
    monthly_limit: float | None = None


class TransactionBase(BaseModel):
    date: dt.date
    type: TransactionType
    amount: float = Field(gt=0, allow_inf_nan=False)
    account_id: int
    to_account_id: int | None = None
    category_id: int | None = None
    note: str | None = None


class TransactionCreate(TransactionBase):
    pass


class TransactionDeleteAllRequest(BaseModel):
    confirmation: str


class TransactionUpdate(BaseModel):
    date: dt.date | None = None
    type: TransactionType | None = None
    amount: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    account_id: int | None = None
    to_account_id: int | None = None
    category_id: int | None = None
    note: str | None = None


class TransactionOut(TransactionBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    recurring_rule_id: int | None = None
    account_name: str | None = None
    to_account_name: str | None = None
    category_name: str | None = None


class RecurringRuleBase(BaseModel):
    type: TransactionType
    amount: float = Field(gt=0, allow_inf_nan=False)
    account_id: int
    to_account_id: int | None = None
    category_id: int | None = None
    note: str | None = None
    frequency: Frequency
    interval: int = 1
    start_date: dt.date
    end_date: dt.date | None = None


class RecurringRuleCreate(RecurringRuleBase):
    interval: int = Field(default=1, ge=1)


class RecurringRuleUpdate(BaseModel):
    amount: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    note: str | None = None
    end_date: dt.date | None = None
    active: bool | None = None


class RecurringRuleOut(RecurringRuleBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    next_run_date: dt.date
    active: bool
    account_name: str | None = None
    category_name: str | None = None


class BudgetSet(BaseModel):
    category_id: int
    monthly_limit: float = Field(ge=0)


class ImportPreviewRow(BaseModel):
    row: int
    date: dt.date | None = None
    type: TransactionType | None = None
    amount: float | None = None
    account_id: int | None = None
    account_name: str | None = None
    to_account_id: int | None = None
    to_account_name: str | None = None
    category_id: int | None = None
    category_name: str | None = None
    source_category_name: str | None = None
    note: str | None = None
    valid: bool
    errors: list[str] = []
    warnings: list[str] = []


class ImportPreviewOut(BaseModel):
    total: int
    valid: int
    invalid: int
    rows: list[ImportPreviewRow]


class ImportConfirmItem(BaseModel):
    date: dt.date
    type: TransactionType
    amount: float = Field(gt=0)
    account_id: int
    to_account_id: int | None = None
    category_id: int | None = None
    new_category_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ] | None = None
    note: str | None = None


class ImportConfirmRequest(BaseModel):
    items: list[ImportConfirmItem] = Field(min_length=1)


class ImportConfirmOut(BaseModel):
    created: int
    transactions: list[TransactionOut]


class DebtBase(BaseModel):
    kind: DebtKind
    counterparty_type: CounterpartyType
    counterparty_name: str = Field(min_length=1, max_length=160)
    original_amount: float = Field(gt=0)
    started_on: dt.date
    due_date: dt.date | None = None
    note: str | None = None


class DebtCreate(DebtBase):
    account_id: int | None = None
    record_on_account: bool = False


class DebtOut(DebtBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    paid_amount: float = 0
    remaining_amount: float
    is_closed: bool


class DebtPaymentCreate(BaseModel):
    date: dt.date
    amount: float = Field(gt=0)
    account_id: int | None = None
    record_on_account: bool = False
    note: str | None = None


class DebtPaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    debt_id: int
    date: dt.date
    amount: float
    account_id: int | None = None
    account_name: str | None = None
    note: str | None = None

