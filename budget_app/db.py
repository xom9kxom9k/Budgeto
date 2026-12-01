from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from budget_app.config import get_database_url

engine = create_engine(
    get_database_url(),
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from budget_app import models  # noqa: F401  (регистрирует модели в Base)

    with engine.begin() as connection:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
        Base.metadata.create_all(bind=connection)
        columns = inspect(connection).get_columns("recurring_rules")
        if not any(column["name"] == "monthly_day" for column in columns):
            from budget_app.services.recurring_service import monthly_run_date

            connection.exec_driver_sql("ALTER TABLE recurring_rules ADD COLUMN monthly_day INTEGER")
            rules = models.RecurringRule.__table__
            monthly = connection.execute(
                select(rules.c.id, rules.c.start_date, rules.c.next_run_date)
                .where(rules.c.frequency == models.Frequency.monthly)
            ).all()
            for rule_id, start_date, next_run in monthly:
                day = start_date.day
                match_date = monthly_run_date(next_run, day)
                connection.execute(
                    rules.update().where(rules.c.id == rule_id).values(
                        monthly_day=day, next_run_date=max(next_run, match_date)
                    )
                )
