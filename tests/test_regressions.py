"""Regression checks: python -m unittest discover -s tests -v."""
from __future__ import annotations

import asyncio
import datetime as dt
import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch

# Importing the application must never open the user's database during tests.
_data_dir = tempfile.TemporaryDirectory(prefix="budget-tests-")
_previous_data_dir = os.environ.get("BUDGET_DATA_DIR")
os.environ["BUDGET_DATA_DIR"] = _data_dir.name
try:
    from budget_app.db import Base, get_db, init_db
    from budget_app.main import app
    from budget_app.models import Account, DebtPayment, Frequency, RecurringRule
    from budget_app.services.recurring_service import advance_date, process_due_recurring_rules
    from budget_app.services.import_service import parse_xlsx
finally:
    if _previous_data_dir is None:
        os.environ.pop("BUDGET_DATA_DIR", None)
    else:
        os.environ["BUDGET_DATA_DIR"] = _previous_data_dir

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from openpyxl import Workbook


class RegressionTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)

        def override_db():
            with self.sessions() as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        self.account_id = self.request("POST", "/api/accounts", {
            "name": "Карта", "initial_balance": 1000
        }, 201)["id"]

    def tearDown(self):
        app.dependency_overrides.pop(get_db, None)
        self.engine.dispose()

    def request(self, method, path, data=None, status=200):
        # A small ASGI client keeps the tests dependency-free (no httpx required).
        async def run():
            raw = json.dumps(data).encode() if data is not None else b""
            messages = []
            consumed = False

            async def receive():
                nonlocal consumed
                if not consumed:
                    consumed = True
                    return {"type": "http.request", "body": raw, "more_body": False}
                await asyncio.Event().wait()

            async def send(message):
                messages.append(message)

            route, _, query = path.partition("?")
            await app({
                "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
                "method": method, "scheme": "http", "path": route,
                "raw_path": route.encode(), "query_string": query.encode(),
                "root_path": "", "headers": [(b"content-type", b"application/json")],
                "client": ("127.0.0.1", 1234), "server": ("test", 80),
            }, receive, send)
            actual = next(m["status"] for m in messages if m["type"] == "http.response.start")
            body = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
            self.assertEqual(actual, status, body.decode())
            return json.loads(body) if body else None

        return asyncio.run(run())

    def transaction(self, **changes):
        data = {"date": "2026-10-13", "type": "expense", "amount": 100,
                "account_id": self.account_id}
        data.update(changes)
        return self.request("POST", "/api/transactions", data, 201)

    def rule(self, **changes):
        data = {"type": "expense", "amount": 100, "account_id": self.account_id,
                "frequency": "daily", "start_date": "2026-10-13"}
        data.update(changes)
        return self.request("POST", "/api/recurring", data, 201)

    def test_dashboard_uses_earliest_operation_date(self):
        path = "/api/analytics/first-transaction-date"
        self.assertIsNone(self.request("GET", path))
        self.transaction(date="2026-10-13")
        destination = self.request("POST", "/api/accounts", {"name": "Наличные"}, 201)
        first = self.transaction(date="2025-01-08", type="transfer", to_account_id=destination["id"])
        self.assertEqual(self.request("GET", path), "2025-01-08")
        self.request("DELETE", f"/api/transactions/{first['id']}", status=204)
        self.assertEqual(self.request("GET", path), "2026-10-13")

    def test_invalid_amount_updates_leave_history_and_balance_intact(self):
        tx = self.transaction()
        for amount in (0, -10, None):
            with self.subTest(amount=amount):
                self.request("PATCH", f"/api/transactions/{tx['id']}", {"amount": amount}, 422)
                self.assertEqual(self.request("GET", "/api/transactions")[0]["amount"], 100)
                self.assertEqual(self.request("GET", "/api/accounts")[0]["balance"], 900)

    def test_null_required_transaction_fields_are_rejected(self):
        tx = self.transaction()
        for field in ("date", "type", "account_id"):
            with self.subTest(field=field):
                self.request("PATCH", f"/api/transactions/{tx['id']}", {field: None}, 422)
        self.assertEqual(self.request("GET", "/api/transactions")[0]["date"], tx["date"])

    def test_invalid_transaction_references_do_not_change_record(self):
        tx = self.transaction()
        changes = [
            {"account_id": 999}, {"category_id": 999}, {"category_id": 0},
            {"type": "transfer"},
            {"type": "transfer", "to_account_id": 999},
            {"type": "transfer", "to_account_id": self.account_id},
        ]
        for patch in changes:
            with self.subTest(patch=patch):
                self.request("PATCH", f"/api/transactions/{tx['id']}", patch, 400)
                self.assertEqual(self.request("GET", "/api/transactions")[0]["type"], "expense")

    def test_category_kind_must_match_transaction(self):
        cat = self.request("POST", "/api/categories", {"name": "Зарплата", "kind": "income"}, 201)
        tx = self.transaction()
        self.request("PATCH", f"/api/transactions/{tx['id']}", {"category_id": cat["id"]}, 400)
        updated = self.request("PATCH", f"/api/transactions/{tx['id']}", {
            "type": "income", "category_id": cat["id"]
        })
        self.assertEqual(updated["category_name"], "Зарплата")

    def test_partial_transfer_update_and_type_switch(self):
        other = self.request("POST", "/api/accounts", {"name": "Наличные"}, 201)
        tx = self.transaction(type="transfer", to_account_id=other["id"])
        updated = self.request("PATCH", f"/api/transactions/{tx['id']}", {"amount": 50})
        self.assertEqual(updated["to_account_id"], other["id"])
        balances = {a["id"]: a["balance"] for a in self.request("GET", "/api/accounts")}
        self.assertEqual(balances, {self.account_id: 950, other["id"]: 50})
        updated = self.request("PATCH", f"/api/transactions/{tx['id']}", {"type": "expense"})
        self.assertIsNone(updated["to_account_id"])
        self.assertIsNone(updated["to_account_name"])

    def test_optional_transaction_fields_can_be_cleared(self):
        cat = self.request("POST", "/api/categories", {"name": "Еда", "kind": "expense"}, 201)
        tx = self.transaction(category_id=cat["id"], note="Магазин")
        updated = self.request("PATCH", f"/api/transactions/{tx['id']}", {"category_id": None, "note": None})
        self.assertIsNone(updated["category_id"])
        self.assertIsNone(updated["note"])

    def test_nonpositive_intervals_are_rejected_by_api(self):
        for interval in (0, -1):
            with self.subTest(interval=interval):
                self.request("POST", "/api/recurring", {
                    "type": "expense", "amount": 1, "account_id": self.account_id,
                    "frequency": "daily", "interval": interval, "start_date": "2026-10-13"
                }, 422)
        self.assertEqual(self.request("GET", "/api/recurring"), [])

    def test_old_invalid_rules_are_disabled_and_valid_rule_is_processed(self):
        valid = self.rule()
        with self.sessions() as db:
            for interval in (0, -1):
                db.add(RecurringRule(type="expense", amount=10, account_id=self.account_id,
                       frequency="daily", interval=interval, start_date=dt.date(2026, 10, 13),
                       next_run_date=dt.date(2026, 10, 13)))
            db.commit()
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 10, 15)), 3)
        with self.sessions() as db:
            rules = db.scalars(select(RecurringRule)).all()
            self.assertTrue(next(r for r in rules if r.id == valid["id"]).active)
            self.assertTrue(all(not r.active for r in rules if r.interval < 1))
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 10, 15)), 0)
        self.assertEqual(len(self.request("GET", "/api/recurring")), 3)
        self.assertEqual(len(self.request("GET", "/api/transactions")), 3)

    def test_disabling_invalid_rule_is_committed_even_without_transactions(self):
        rule = self.rule()
        with self.sessions() as db:
            db.get(RecurringRule, rule["id"]).interval = 0
            db.commit()
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 10, 13)), 0)
        self.assertFalse(self.request("GET", "/api/recurring")[0]["active"])
        self.request("PATCH", f"/api/recurring/{rule['id']}", {"active": True}, 400)

    def test_advance_date_rejects_nonpositive_intervals(self):
        for frequency in Frequency:
            for interval in (0, -1):
                with self.subTest(frequency=frequency, interval=interval):
                    with self.assertRaises(ValueError):
                        advance_date(dt.date(2026, 10, 13), frequency, interval)

    def test_recurring_amount_updates_cannot_poison_generated_transactions(self):
        rule = self.rule()
        for amount in (0, -1, None):
            with self.subTest(amount=amount):
                self.request("PATCH", f"/api/recurring/{rule['id']}", {"amount": amount}, 422)
        self.assertEqual(self.request("GET", "/api/recurring")[0]["amount"], 100)

    def test_account_used_by_future_or_paused_rule_cannot_be_deleted(self):
        rule = self.rule(start_date="2099-01-01")
        for active in (True, False):
            self.request("PATCH", f"/api/recurring/{rule['id']}", {"active": active})
            self.request("DELETE", f"/api/accounts/{self.account_id}", status=400)
        new = self.request("POST", "/api/accounts", {"name": "Новый"}, 201)
        self.assertNotEqual(new["id"], self.account_id)
        self.request("PATCH", f"/api/accounts/{self.account_id}", {"archived": True})

    def test_account_used_as_recurring_transfer_destination_cannot_be_deleted(self):
        destination = self.request("POST", "/api/accounts", {"name": "Получатель"}, 201)
        self.rule(type="transfer", to_account_id=destination["id"], start_date="2099-01-01")
        self.request("DELETE", f"/api/accounts/{destination['id']}", status=400)

    def test_account_used_by_debt_payment_cannot_be_deleted(self):
        debt = self.request("POST", "/api/debts", {
            "kind": "receivable", "counterparty_type": "person", "counterparty_name": "Иван",
            "original_amount": 100, "started_on": "2026-10-13"
        }, 201)
        with self.sessions.begin() as db:
            db.add(DebtPayment(debt_id=debt["id"], date=dt.date(2026, 10, 13),
                               amount=50, account_id=self.account_id))
        self.request("DELETE", f"/api/accounts/{self.account_id}", status=400)

    def test_debt_records_and_payments_do_not_change_finances(self):
        self.transaction(type="income", amount=200)
        self.transaction(note="Оформление: Иван")
        period = "?date_from=2026-10-12&date_to=2026-10-14"
        summary_path = "/api/analytics/summary" + period
        history_path = "/api/analytics/net-worth-history" + period
        paths = [summary_path, history_path, "/api/analytics/income-expense" + period,
                 "/api/analytics/category-breakdown" + period, "/api/accounts", "/api/transactions"]
        before = {path: self.request("GET", path) for path in paths}
        self.assertEqual((before[summary_path]["income"], before[summary_path]["expense"],
                          before[summary_path]["net_worth"]), (200, 100, 1100))

        legacy_fields = {"account_id": self.account_id, "record_on_account": True}
        receivable = self.request("POST", "/api/debts", {
            "kind": "receivable", "counterparty_name": "Иван", "original_amount": 300,
            "started_on": "2026-10-12", **legacy_fields,
        }, 201)
        payable = self.request("POST", "/api/debts", {
            "kind": "payable", "counterparty_name": "Анна", "original_amount": 150,
            "started_on": "2026-10-14", **legacy_fields,
        }, 201)
        payment_path = f"/api/debts/{receivable['id']}/payments"
        updated = self.request("POST", payment_path, {
            "date": "2026-10-13", "amount": 125, **legacy_fields,
        }, 201)
        self.assertEqual(updated["remaining_amount"], 175)
        self.assertIsNone(self.request("GET", payment_path)[0]["account_id"])
        debts = {debt["id"]: debt["remaining_amount"] for debt in self.request("GET", "/api/debts")}
        self.assertEqual(debts, {receivable["id"]: 175, payable["id"]: 150})

        for path, expected in before.items():
            with self.subTest(path=path):
                self.assertEqual(self.request("GET", path), expected)
        for path in (summary_path, history_path):
            self.assertEqual(self.request("GET", path + "&capital_scope=all"), before[path])

    def test_unreferenced_account_can_still_be_deleted(self):
        self.request("DELETE", f"/api/accounts/{self.account_id}", status=204)
        self.assertEqual(self.request("GET", "/api/accounts"), [])

    def test_rules_with_missing_accounts_are_disabled(self):
        rule = self.rule()
        with self.sessions() as db:
            db.get(RecurringRule, rule["id"]).account_id = 999
            db.commit()
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 10, 13)), 0)
        self.assertFalse(self.request("GET", "/api/recurring")[0]["active"])
        self.assertEqual(self.request("GET", "/api/transactions"), [])

    def test_invalid_recurring_transfer_destination_is_rejected(self):
        for destination in (None, self.account_id, 999):
            self.request("POST", "/api/recurring", {
                "type": "transfer", "amount": 100, "account_id": self.account_id,
                "to_account_id": destination, "frequency": "daily", "start_date": "2026-10-13"
            }, 400)

    def test_invalid_currency_is_rejected_on_create_and_update(self):
        for currency in ("", " ", "RU", "RUBL", "123", "РUB", "USD", "EUR", None):
            with self.subTest(currency=currency):
                self.request("POST", "/api/accounts", {"name": "Bad", "currency": currency}, 422)
                self.request("PATCH", f"/api/accounts/{self.account_id}", {"currency": currency}, 422)
                accounts = self.request("GET", "/api/accounts")
                self.assertEqual(len(accounts), 1)
                self.assertEqual(accounts[0]["currency"], "RUB")

    def test_currency_is_normalized(self):
        account = self.request("POST", "/api/accounts", {"name": "Карта", "currency": " rub "}, 201)
        self.assertEqual(account["currency"], "RUB")
        updated = self.request("PATCH", f"/api/accounts/{account['id']}", {"currency": " rUb "})
        self.assertEqual(updated["currency"], "RUB")

    def test_legacy_invalid_currency_can_be_listed_and_repaired(self):
        with self.sessions() as db:
            db.get(Account, self.account_id).currency = ""
            db.commit()
        self.assertEqual(self.request("GET", "/api/accounts")[0]["currency"], "")
        updated = self.request("PATCH", f"/api/accounts/{self.account_id}", {"currency": "RUB"})
        self.assertEqual(updated["currency"], "RUB")

    def test_minimum_amount_applies_before_writing_transactions(self):
        item = {"date": "2026-10-13", "type": "expense", "amount": 0.001,
                "account_id": self.account_id}
        self.request("POST", "/api/transactions", item, 422)
        self.request("POST", "/api/transactions/import", {"items": [item]}, 422)
        self.request("POST", "/api/recurring", {
            **item, "frequency": "daily", "start_date": "2026-10-13",
        }, 422)
        self.assertEqual(self.request("GET", "/api/transactions"), [])
        self.assertEqual(self.request("GET", "/api/recurring"), [])
        tx = self.transaction(amount=1)
        self.request("PATCH", f"/api/transactions/{tx['id']}", {"amount": 0.99}, 422)
        rule = self.rule(amount=1.01)
        self.request("PATCH", f"/api/recurring/{rule['id']}", {"amount": 0.99}, 422)
        self.assertEqual(self.request("GET", "/api/transactions")[0]["amount"], 1)

    def test_old_subcent_operation_does_not_break_history(self):
        tx = self.transaction()
        with self.engine.begin() as conn:
            conn.exec_driver_sql("UPDATE transactions SET amount = 0.001 WHERE id = ?", (tx["id"],))
        self.assertEqual(self.request("GET", "/api/transactions")[0]["amount"], 0)
        updated = self.request("PATCH", f"/api/transactions/{tx['id']}", {"note": "Старая запись"})
        self.assertEqual(updated["note"], "Старая запись")
        with self.engine.connect() as conn:
            self.assertEqual(conn.exec_driver_sql("SELECT amount FROM transactions").scalar(), 0.001)

    def test_old_subcent_rule_stays_visible_and_does_not_generate_operations(self):
        rule = self.rule()
        with self.sessions() as db:
            db.get(RecurringRule, rule["id"]).amount = 0.001
            db.commit()
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 10, 13)), 0)
        listed = self.request("GET", "/api/recurring")[0]
        self.assertEqual(listed["amount"], 0)
        self.assertFalse(listed["active"])
        self.assertEqual(self.request("GET", "/api/transactions"), [])

    def test_legacy_foreign_account_is_visible_but_excluded_from_ruble_analytics(self):
        foreign = self.request("POST", "/api/accounts", {"name": "Старый счёт", "initial_balance": 200}, 201)
        historic = self.transaction(account_id=foreign["id"], type="income", amount=10)
        with self.sessions() as db:
            db.get(Account, foreign["id"]).currency = "USD"
            db.commit()
        item = {"date": "2026-10-13", "type": "expense", "amount": 10, "account_id": foreign["id"]}
        self.request("POST", "/api/transactions", item, 400)
        self.request("POST", "/api/transactions/import", {"items": [item]}, 400)
        self.request("POST", "/api/transactions", {
            **item, "type": "transfer", "account_id": self.account_id, "to_account_id": foreign["id"],
        }, 400)
        self.request("POST", "/api/recurring", {**item, "frequency": "daily", "start_date": item["date"]}, 400)
        self.assertEqual(self.request("GET", "/api/transactions")[0]["id"], historic["id"])
        summary = self.request("GET", "/api/analytics/summary?date_from=2026-10-01&date_to=2026-10-31")
        self.assertEqual((summary["net_worth"], summary["income"]), (1000, 0))
        self.assertEqual(self.request("PATCH", f"/api/accounts/{foreign['id']}", {"archived": True})["currency"], "USD")

    def test_import_preview_blocks_subruble_amounts_and_foreign_currency(self):
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Доходы"
        sheet.append(["Дата и время", "Категория", "Счёт", "Сумма в валюте учета", "Валюта учета"])
        for amount, currency in ((0.999, "RUB"), (1, "USD"), (1, "RUB")):
            sheet.append(["2026-10-13", "", "Карта", amount, currency])
        content = io.BytesIO()
        workbook.save(content)
        with self.sessions() as db:
            rows = parse_xlsx(content.getvalue(), db)["rows"]
        self.assertEqual([row["valid"] for row in rows], [False, False, True])
        self.assertEqual(rows[0]["amount"], 0.999)
        self.assertTrue(rows[1]["unsupported_currency"])

    def test_bulk_delete_requires_exact_phrase_and_clears_all_transaction_types(self):
        destination = self.request("POST", "/api/accounts", {"name": "Наличные"}, 201)
        category = self.request("POST", "/api/categories", {"name": "Магазин", "kind": "expense"}, 201)
        rule = self.rule(category_id=category["id"], start_date="2028-01-01")
        for fields in (
            {"type": "income"},
            {"category_id": category["id"]},
            {"type": "transfer", "to_account_id": destination["id"]},
        ):
            self.transaction(**fields)
        with self.sessions() as db:
            process_due_recurring_rules(db, dt.date(2028, 1, 1))

        self.request("DELETE", "/api/transactions", status=422)
        self.request("DELETE", "/api/transactions", {"confirmation": "удалить все операции"}, 400)
        self.assertEqual(len(self.request("GET", "/api/transactions")), 4)
        self.request("DELETE", "/api/transactions?type=expense", {
            "confirmation": "УДАЛИТЬ ВСЕ ОПЕРАЦИИ",
        }, 204)
        self.assertEqual(self.request("GET", "/api/transactions"), [])
        accounts = {account["id"]: account for account in self.request("GET", "/api/accounts")}
        self.assertEqual(accounts[self.account_id]["balance"], 1000)
        self.assertEqual(accounts[destination["id"]]["balance"], 0)
        self.assertEqual(self.request("GET", "/api/categories"), [category])
        recurring = self.request("GET", "/api/recurring")[0]
        self.assertEqual(recurring["id"], rule["id"])
        self.assertEqual(recurring["next_run_date"], "2028-01-02")

    def test_both_excel_formats_match_category_forms_and_flag_unknown_names(self):
        shop = self.request("POST", "/api/categories", {"name": "Магазин", "kind": "expense"}, 201)
        for name, kind in (
            ("Магазины", "income"), ("Транспорт", "income"),
            ("Ремонт", "expense"), ("Зелёный магазин", "expense"),
            ("МАГАЗИН", "expense"), ("Банк", "expense"), ("Банка", "expense"),
        ):
            category = self.request("POST", "/api/categories", {"name": name, "kind": kind}, 201)
            if name == "МАГАЗИН":
                self.request("PATCH", f"/api/categories/{category['id']}", {"archived": True})

        for finance_export in (False, True):
            with self.subTest(finance_export=finance_export):
                workbook = Workbook()
                sheet = workbook.active
                if finance_export:
                    sheet.title = "Расходы"
                    sheet.append(["Дата и время", "Категория", "Счёт", "Сумма в валюте учета"])
                else:
                    sheet.append(["Дата", "Тип", "Категория", "Счёт", "Сумма"])
                for name in (
                    " МАГАЗИНЫ ", "ремонт", "Зеленые  магазины", "Транспорт", "Хобби", "Банки", "Банк", "",
                ):
                    prefix = ["2026-10-13"] if finance_export else ["2026-10-13", "Расход"]
                    sheet.append([*prefix, name, "Карта", 100])
                content = io.BytesIO()
                workbook.save(content)
                with self.sessions() as db:
                    rows = parse_xlsx(content.getvalue(), db)["rows"]
                self.assertEqual([row["valid"] for row in rows], [True, True, True, False, False, False, True, True])
                self.assertEqual(rows[0]["category_id"], shop["id"])
                self.assertEqual(rows[0]["source_category_name"], "МАГАЗИНЫ")
                self.assertEqual(rows[2]["category_name"], "Зелёный магазин")
                self.assertEqual(rows[4]["source_category_name"], "Хобби")
                self.assertIsNone(rows[4]["category_id"])
                self.assertIsNone(rows[5]["category_id"])
                self.assertEqual(rows[6]["category_name"], "Банк")

    def test_import_creates_confirmed_categories_once_per_kind(self):
        item = {
            "date": "2026-10-13", "type": "expense", "amount": 100,
            "account_id": self.account_id, "new_category_name": "Хобби",
        }
        self.request("POST", "/api/transactions/import", {
            "items": [item, {**item, "account_id": 999}],
        }, 400)
        self.assertEqual(self.request("GET", "/api/categories"), [])
        self.assertEqual(self.request("GET", "/api/transactions"), [])

        imported = self.request("POST", "/api/transactions/import", {
            "items": [item, {**item, "new_category_name": " хобби "}, {**item, "type": "income"}],
        }, 201)["transactions"]
        expense, second_expense, income = imported
        self.assertEqual(expense["category_id"], second_expense["category_id"])
        self.assertNotEqual(expense["category_id"], income["category_id"])
        self.assertEqual(len(self.request("GET", "/api/categories")), 2)

        again = self.request("POST", "/api/transactions/import", {"items": [item]}, 201)
        self.assertEqual(again["transactions"][0]["category_id"], expense["category_id"])
        self.assertEqual(len(self.request("GET", "/api/categories")), 2)

    def test_monthly_rule_uses_chosen_day_or_end_of_month(self):
        default = self.rule(frequency="monthly", start_date="2028-01-01")
        chosen = self.rule(frequency="monthly", start_date="2028-01-01", monthly_day=30)
        later = self.rule(frequency="monthly", start_date="2028-01-20", monthly_day=15)
        self.assertEqual(default["next_run_date"], "2028-01-31")
        self.assertEqual(chosen["next_run_date"], "2028-01-30")
        self.assertEqual(later["next_run_date"], "2028-02-15")
        with self.sessions() as db:
            self.assertEqual(process_due_recurring_rules(db, dt.date(2028, 3, 31)), 8)
            self.assertEqual(process_due_recurring_rules(db, dt.date(2028, 3, 31)), 0)
        transactions = self.request("GET", "/api/transactions")
        for rule, expected in (
            (default, ["2028-01-31", "2028-02-29", "2028-03-31"]),
            (chosen, ["2028-01-30", "2028-02-29", "2028-03-30"]),
        ):
            dates = sorted(tx["date"] for tx in transactions if tx["recurring_rule_id"] == rule["id"])
            self.assertEqual(dates, expected)

    def test_monthly_migration_restores_original_day_without_replaying_history(self):
        rule = self.rule(frequency="monthly", start_date="2026-01-31", monthly_day=31)
        with self.engine.begin() as conn:
            conn.exec_driver_sql("UPDATE recurring_rules SET next_run_date = '2026-03-28'")
            conn.exec_driver_sql("ALTER TABLE recurring_rules DROP COLUMN monthly_day")
        with patch("budget_app.db.engine", self.engine):
            init_db()
            init_db()
        migrated = self.request("GET", "/api/recurring")[0]
        self.assertEqual((migrated["id"], migrated["monthly_day"], migrated["next_run_date"]),
                         (rule["id"], 31, "2026-03-31"))
        with self.sessions() as db:
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 3, 30)), 0)
            self.assertEqual(process_due_recurring_rules(db, dt.date(2026, 3, 31)), 1)

    def test_category_used_by_paused_rule_cannot_be_deleted(self):
        category = self.request("POST", "/api/categories", {"name": "Тест", "kind": "expense"}, 201)
        rule = self.rule(category_id=category["id"])
        self.request("PATCH", f"/api/recurring/{rule['id']}", {"active": False})
        path = f"/api/categories/{category['id']}"
        blocked = self.request("DELETE", path, status=400)
        self.assertIn("регулярное правило", blocked["detail"])
        self.request("DELETE", f"/api/recurring/{rule['id']}", status=204)
        self.request("DELETE", path, status=204)

    def test_category_and_budget_month_validation(self):
        category = self.request("POST", "/api/categories", {"name": "Тест", "kind": "expense"}, 201)
        path = f"/api/categories/{category['id']}"
        for field in ("name", "archived"):
            self.request("PATCH", path, {field: None}, 422)
        self.assertEqual(self.request("GET", "/api/categories")[0]["name"], "Тест")
        path = "/api/analytics/budget-progress?month="
        for month in ("2026-13", "2026-00", "0000-01", "oops", "2026-1"):
            self.request("GET", path + month, status=422)
        self.request("GET", path + "9999-12")


if __name__ == "__main__":
    unittest.main()
