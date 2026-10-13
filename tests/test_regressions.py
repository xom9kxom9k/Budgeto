"""Regression checks: python -m unittest discover -s tests -v."""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import os
import tempfile
import unittest

# Importing the application must never open the user's database during tests.
_data_dir = tempfile.TemporaryDirectory(prefix="budget-tests-")
_previous_data_dir = os.environ.get("BUDGET_DATA_DIR")
os.environ["BUDGET_DATA_DIR"] = _data_dir.name
try:
    from budget_app.db import Base, get_db
    from budget_app.main import app
    from budget_app.models import Account, Frequency, RecurringRule
    from budget_app.services.recurring_service import advance_date, process_due_recurring_rules
finally:
    if _previous_data_dir is None:
        os.environ.pop("BUDGET_DATA_DIR", None)
    else:
        os.environ["BUDGET_DATA_DIR"] = _previous_data_dir

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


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
        self.request("POST", f"/api/debts/{debt['id']}/payments", {
            "date": "2026-10-13", "amount": 50, "account_id": self.account_id,
            "record_on_account": False
        }, 201)
        self.request("DELETE", f"/api/accounts/{self.account_id}", status=400)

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
        for currency in ("", " ", "RU", "RUBL", "123", "РUB", None):
            with self.subTest(currency=currency):
                self.request("POST", "/api/accounts", {"name": "Bad", "currency": currency}, 422)
                self.request("PATCH", f"/api/accounts/{self.account_id}", {"currency": currency}, 422)
                accounts = self.request("GET", "/api/accounts")
                self.assertEqual(len(accounts), 1)
                self.assertEqual(accounts[0]["currency"], "RUB")

    def test_currency_is_normalized(self):
        account = self.request("POST", "/api/accounts", {"name": "USD", "currency": " usd "}, 201)
        self.assertEqual(account["currency"], "USD")
        updated = self.request("PATCH", f"/api/accounts/{account['id']}", {"currency": " eur "})
        self.assertEqual(updated["currency"], "EUR")

    def test_legacy_invalid_currency_can_be_listed_and_repaired(self):
        with self.sessions() as db:
            db.get(Account, self.account_id).currency = ""
            db.commit()
        self.assertEqual(self.request("GET", "/api/accounts")[0]["currency"], "")
        updated = self.request("PATCH", f"/api/accounts/{self.account_id}", {"currency": "RUB"})
        self.assertEqual(updated["currency"], "RUB")


if __name__ == "__main__":
    unittest.main()
