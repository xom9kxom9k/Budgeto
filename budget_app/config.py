"""Пути и настройки приложения.

Данные всегда хранятся в каталоге пользователя, а не в текущей рабочей
директории — так после перезапуска приложение видит те же данные независимо
от того, откуда была вызвана команда `budget`.
"""

from __future__ import annotations

import os
from pathlib import Path


def get_data_dir() -> Path:
    """Возвращает (и создаёт) каталог для хранения данных приложения."""
    override = os.environ.get("BUDGET_DATA_DIR")
    if override:
        data_dir = Path(override).expanduser()
    else:
        data_dir = Path.home() / ".budget"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


def get_database_path() -> Path:
    return get_data_dir() / "budget.db"


def get_database_url() -> str:
    return f"sqlite:///{get_database_path()}"


DEFAULT_HOST = os.environ.get("BUDGET_HOST", "127.0.0.1")
DEFAULT_PORT = int(os.environ.get("BUDGET_PORT", "8765"))
