"""FilePress entry point: long-polling runner.

Token handling: the token is read from the env file (default
<project>/filepress.env, override with FILEPRESS_ENV). If no token is
configured yet, the process stays alive and re-checks the file every
30 seconds — so the systemd service can be enabled *before* the bot
exists, and it starts working the moment the token is pasted in.
"""
from __future__ import annotations

import os
import sys
import time

PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_ENV = os.path.join(PROJECT_DIR, "filepress.env")
DEFAULT_DB = os.path.join(PROJECT_DIR, "filepress.sqlite3")
DEFAULT_WORKDIR = os.path.join(PROJECT_DIR, "tmp")


def log(msg: str) -> None:
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)


def read_token(env_path: str) -> str:
    """Read TELEGRAM_BOT_TOKEN from the process env or the env file."""
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if token:
        return token
    try:
        with open(env_path) as fh:
            for line in fh:
                line = line.strip()
                if line.startswith("TELEGRAM_BOT_TOKEN="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return ""


def wait_for_token(env_path: str) -> str:
    token = read_token(env_path)
    announced = False
    while not token:
        if not announced:
            log(f"No TELEGRAM_BOT_TOKEN yet (looked in env and {env_path}). "
                "Waiting — paste the BotFather token into the env file.")
            announced = True
        time.sleep(30)
        token = read_token(env_path)
    log("Token found, starting polling.")
    return token


def run() -> int:
    from .api import TelegramAPI, TelegramError
    from .app import FilePressApp
    from .store import Store

    env_path = os.environ.get("FILEPRESS_ENV", DEFAULT_ENV)
    token = wait_for_token(env_path)

    os.makedirs(DEFAULT_WORKDIR, exist_ok=True)
    store = Store(os.environ.get("FILEPRESS_DB", DEFAULT_DB))
    api = TelegramAPI(token)
    app = FilePressApp(api, store, workdir=DEFAULT_WORKDIR)

    try:
        offset = int(store.get_meta("update_offset", "0") or 0)
    except ValueError:
        offset = 0

    log("FilePress polling started.")
    while True:
        try:
            updates = api.get_updates(offset, timeout=25)
        except Exception as exc:  # network hiccup, proxy restart, ...
            log(f"getUpdates error: {exc}; retrying in 5s")
            time.sleep(5)
            continue
        for update in updates:
            offset = max(offset, update["update_id"] + 1)
            try:
                app.handle_update(update)
            except TelegramError as exc:
                log(f"update {update['update_id']} telegram error: {exc}")
            except Exception as exc:  # never let one bad update kill the bot
                log(f"update {update['update_id']} error: {exc!r}")
        if updates:
            store.set_meta("update_offset", str(offset))


if __name__ == "__main__":
    sys.exit(run())
