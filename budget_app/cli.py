from __future__ import annotations

import argparse
import threading
import time
import webbrowser

import uvicorn

from budget_app.config import DEFAULT_HOST, DEFAULT_PORT, get_database_path


def main() -> None:
    parser = argparse.ArgumentParser(prog="budget", description="Локальное приложение личного бюджета")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Хост для веб-сервера")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Порт для веб-сервера")
    parser.add_argument(
        "--no-browser", action="store_true", help="Не открывать браузер автоматически"
    )
    args = parser.parse_args()

    url = f"http://{args.host}:{args.port}"
    print("Личный бюджет")
    print(f"  Данные:  {get_database_path()}")
    print(f"  Адрес:   {url}")
    print("  Остановка: Ctrl+C")
    print()

    if not args.no_browser:
        threading.Thread(target=_open_browser_delayed, args=(url,), daemon=True).start()

    uvicorn.run("budget_app.main:app", host=args.host, port=args.port, log_level="info")


def _open_browser_delayed(url: str, delay: float = 1.0) -> None:
    time.sleep(delay)
    webbrowser.open(url)


if __name__ == "__main__":
    main()
