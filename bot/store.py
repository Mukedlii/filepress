"""SQLite state for FilePress: users, quota, payments ledger, sessions.

Quota model (checked in this order):
  1. Day Pass active (day_pass_until > now)  -> unlimited, nothing consumed
  2. Power Pack credits > 0                  -> consume 1 credit
  3. Free tier: FREE_PER_DAY conversions per UTC day -> consume 1 free slot
Payments are credited exactly once: payments.charge_id is UNIQUE and
credit_pack() returns False for a duplicate charge id.
"""
from __future__ import annotations

import os
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone

FREE_PER_DAY = 3
OWNER_IDS = {
    int(x) for x in os.environ.get("FILEPRESS_OWNER_IDS", "").split(",") if x.strip()
}
RATE_LIMIT_SECONDS = 2.5

# PRICE TEST (started 2026-12-24, approved by Mark): Day Pass 100 -> 50 Stars.
# Power Pack stays 300, free tier stays 3/day. Revert by restoring daypass
# "stars" to 100 and the Day Pass prices in app.py / site/ / README.md.
PACKS = {
    "daypass": {
        "title": "FilePress Day Pass",
        "label": "Day Pass — unlimited for 24 hours",
        "stars": 50,
        "description": "Unlimited FilePress conversions for 24 hours.",
        "kind": "daypass",
        "amount": 24 * 3600,  # seconds
    },
    "power": {
        "title": "FilePress Power Pack",
        "label": "Power Pack — 100 conversions",
        "stars": 300,
        "description": "100 FilePress conversions. Never expires.",
        "kind": "credits",
        "amount": 100,
    },
    # Per-piece product (2026-12-27): e-book -> A5 PDF. NOT covered by the
    # Day Pass / Power Pack / free quota — one payment buys one conversion
    # credit, consumed when a book is converted. If a paid conversion
    # fails, the credit is granted back (see Store.grant_ebook_credit).
    "ebook": {
        "title": "FilePress E-book Conversion",
        "label": "E-book → PDF — 1 book",
        "stars": 30,
        "description": "Convert one e-book (EPUB, MOBI, AZW, AZW3, FB2 or CBZ) to a print-ready A5 PDF.",
        "kind": "ebook",
        "amount": 1,
    },
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    user_id        INTEGER PRIMARY KEY,
    day_pass_until REAL    NOT NULL DEFAULT 0,
    power_credits  INTEGER NOT NULL DEFAULT 0,
    free_date      TEXT    NOT NULL DEFAULT '',
    free_used      INTEGER NOT NULL DEFAULT 0,
    last_action    REAL    NOT NULL DEFAULT 0,
    created_at     REAL    NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS payments (
    charge_id  TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    pack       TEXT    NOT NULL,
    stars      INTEGER NOT NULL,
    credited_at REAL   NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_files (
    id         TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    path       TEXT    NOT NULL,
    kind       TEXT    NOT NULL,
    orig_name  TEXT    NOT NULL DEFAULT '',
    created_at REAL    NOT NULL
);
CREATE TABLE IF NOT EXISTS merge_queue (
    user_id    INTEGER NOT NULL,
    path       TEXT    NOT NULL,
    orig_name  TEXT    NOT NULL DEFAULT '',
    added_at   REAL    NOT NULL
);
CREATE TABLE IF NOT EXISTS image_set (
    user_id    INTEGER NOT NULL,
    path       TEXT    NOT NULL,
    added_at   REAL    NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    ts      REAL    NOT NULL,
    type    TEXT    NOT NULL,
    detail  TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events (type);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts);
"""

# Funnel event types (see Store.log_event).
EVENT_CONVERSION_STARTED = "conversion_started"
EVENT_CONVERSION_DONE = "conversion_done"
EVENT_CONVERSION_FAILED = "conversion_failed"
EVENT_LIMIT_REACHED = "limit_reached"
EVENT_INVOICE_OPENED = "invoice_opened"
EVENT_PAYMENT_SUCCESS = "payment_success"

PENDING_MAX_AGE_SECONDS = 24 * 3600


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


class Store:
    def __init__(self, db_path: str):
        self.db = sqlite3.connect(db_path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self._lock = threading.RLock()  # re-entrant: consume() calls get_user()
        with self._lock:
            self.db.executescript(SCHEMA)
            # Migration: e-book credits column (added 2026-12-27) for DBs
            # created before the column existed.
            cols = {
                row[1] for row in self.db.execute("PRAGMA table_info(users)")
            }
            if "ebook_credits" not in cols:
                self.db.execute(
                    "ALTER TABLE users ADD COLUMN ebook_credits"
                    " INTEGER NOT NULL DEFAULT 0"
                )
            self.db.commit()

    # -- users & quota ---------------------------------------------------
    def get_user(self, user_id: int) -> sqlite3.Row:
        with self._lock:
            row = self.db.execute(
                "SELECT * FROM users WHERE user_id=?", (user_id,)
            ).fetchone()
            if row is None:
                self.db.execute(
                    "INSERT INTO users (user_id, created_at) VALUES (?, ?)",
                    (user_id, time.time()),
                )
                self.db.commit()
                row = self.db.execute(
                    "SELECT * FROM users WHERE user_id=?", (user_id,)
                ).fetchone()
            if row["free_date"] != _today():
                self.db.execute(
                    "UPDATE users SET free_date=?, free_used=0 WHERE user_id=?",
                    (_today(), user_id),
                )
                self.db.commit()
                row = self.db.execute(
                    "SELECT * FROM users WHERE user_id=?", (user_id,)
                ).fetchone()
            return row

    def quota_status(self, user_id: int) -> dict:
        u = self.get_user(user_id)
        now = time.time()
        owner = user_id in OWNER_IDS
        return {
            "owner": owner,
            "day_pass_active": u["day_pass_until"] > now,
            "day_pass_until": u["day_pass_until"],
            "power_credits": u["power_credits"],
            "ebook_credits": u["ebook_credits"],
            "free_left": 999 if owner else max(0, FREE_PER_DAY - u["free_used"]),
            "free_used": u["free_used"],
        }

    def rate_limited(self, user_id: int) -> bool:
        u = self.get_user(user_id)
        return (time.time() - u["last_action"]) < RATE_LIMIT_SECONDS

    def consume(self, user_id: int) -> str | None:
        """Consume quota for one conversion.

        Returns 'daypass' | 'power' | 'free', or None if no quota left.
        Also stamps last_action for rate limiting (only on success).
        """
        with self._lock:
            u = self.get_user(user_id)
            now = time.time()
            if user_id in OWNER_IDS:
                self.db.execute(
                    "UPDATE users SET last_action=? WHERE user_id=?", (now, user_id)
                )
                self.db.commit()
                return "owner"
            if u["day_pass_until"] > now:
                mode = "daypass"
            elif u["power_credits"] > 0:
                self.db.execute(
                    "UPDATE users SET power_credits = power_credits - 1 WHERE user_id=?",
                    (user_id,),
                )
                mode = "power"
            elif u["free_used"] < FREE_PER_DAY:
                self.db.execute(
                    "UPDATE users SET free_used = free_used + 1 WHERE user_id=?",
                    (user_id,),
                )
                mode = "free"
            else:
                return None
            self.db.execute(
                "UPDATE users SET last_action=? WHERE user_id=?", (now, user_id)
            )
            self.db.commit()
            return mode

    def refund(self, user_id: int, mode: str | None) -> None:
        """Undo a consume() after a failed conversion (fairness)."""
        if mode not in ("power", "free"):
            return
        with self._lock:
            if mode == "power":
                self.db.execute(
                    "UPDATE users SET power_credits = power_credits + 1 WHERE user_id=?",
                    (user_id,),
                )
            else:
                self.db.execute(
                    "UPDATE users SET free_used = MAX(0, free_used - 1) WHERE user_id=?",
                    (user_id,),
                )
            self.db.commit()

    # -- e-book credits -----------------------------------------------------
    def consume_ebook_credit(self, user_id: int) -> bool:
        """Spend one paid e-book conversion credit. False if none left.
        Also stamps last_action for rate limiting (only on success)."""
        with self._lock:
            u = self.get_user(user_id)
            if u["ebook_credits"] <= 0:
                return False
            self.db.execute(
                "UPDATE users SET ebook_credits = ebook_credits - 1,"
                " last_action=? WHERE user_id=?",
                (time.time(), user_id),
            )
            self.db.commit()
            return True

    def grant_ebook_credit(self, user_id: int) -> None:
        """Give one e-book credit without a payment — the compensation
        path when a paid conversion fails, so the user never loses Stars
        silently: they keep a credit and can retry with another file."""
        with self._lock:
            self.get_user(user_id)
            self.db.execute(
                "UPDATE users SET ebook_credits = ebook_credits + 1"
                " WHERE user_id=?",
                (user_id,),
            )
            self.db.commit()

    # -- payments ---------------------------------------------------------
    def credit_pack(self, user_id: int, pack_id: str, charge_id: str) -> bool:
        """Credit a paid pack exactly once per Telegram charge id.

        Returns True if credited now, False if this charge was already
        credited (duplicate successful_payment delivery).
        """
        pack = PACKS[pack_id]
        with self._lock:
            self.get_user(user_id)
            try:
                self.db.execute(
                    "INSERT INTO payments (charge_id, user_id, pack, stars, credited_at)"
                    " VALUES (?, ?, ?, ?, ?)",
                    (charge_id, user_id, pack_id, pack["stars"], time.time()),
                )
            except sqlite3.IntegrityError:
                return False
            if pack["kind"] == "ebook":
                self.db.execute(
                    "UPDATE users SET ebook_credits = ebook_credits + ?"
                    " WHERE user_id=?",
                    (pack["amount"], user_id),
                )
            elif pack["kind"] == "daypass":
                now = time.time()
                row = self.db.execute(
                    "SELECT day_pass_until FROM users WHERE user_id=?", (user_id,)
                ).fetchone()
                until = max(now, row["day_pass_until"]) + pack["amount"]
                self.db.execute(
                    "UPDATE users SET day_pass_until=? WHERE user_id=?",
                    (until, user_id),
                )
            else:
                self.db.execute(
                    "UPDATE users SET power_credits = power_credits + ? WHERE user_id=?",
                    (pack["amount"], user_id),
                )
            self.db.commit()
            return True

    def payment_count(self) -> int:
        with self._lock:
            return self.db.execute("SELECT COUNT(*) c FROM payments").fetchone()["c"]

    # -- pending files / merge queue / image set --------------------------
    def add_pending(self, user_id: int, path: str, kind: str, orig_name: str) -> str:
        pid = uuid.uuid4().hex[:12]
        with self._lock:
            self.db.execute(
                "INSERT INTO pending_files (id, user_id, path, kind, orig_name, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (pid, user_id, path, kind, orig_name, time.time()),
            )
            self.db.commit()
        return pid

    def get_pending(self, pid: str, user_id: int) -> sqlite3.Row | None:
        with self._lock:
            return self.db.execute(
                "SELECT * FROM pending_files WHERE id=? AND user_id=?",
                (pid, user_id),
            ).fetchone()

    def latest_pending(self, user_id: int, kind: str) -> sqlite3.Row | None:
        """Newest pending file of a kind for a user (payment auto-start)."""
        with self._lock:
            return self.db.execute(
                "SELECT * FROM pending_files WHERE user_id=? AND kind=?"
                " ORDER BY created_at DESC LIMIT 1",
                (user_id, kind),
            ).fetchone()

    def drop_pending(self, pid: str) -> None:
        with self._lock:
            self.db.execute("DELETE FROM pending_files WHERE id=?", (pid,))
            self.db.commit()

    def add_merge(self, user_id: int, path: str, orig_name: str) -> int:
        with self._lock:
            self.db.execute(
                "INSERT INTO merge_queue (user_id, path, orig_name, added_at)"
                " VALUES (?, ?, ?, ?)",
                (user_id, path, orig_name, time.time()),
            )
            self.db.commit()
            return self.db.execute(
                "SELECT COUNT(*) c FROM merge_queue WHERE user_id=?", (user_id,)
            ).fetchone()["c"]

    def list_merge(self, user_id: int) -> list[sqlite3.Row]:
        with self._lock:
            return self.db.execute(
                "SELECT * FROM merge_queue WHERE user_id=? ORDER BY added_at",
                (user_id,),
            ).fetchall()

    def clear_merge(self, user_id: int) -> list[str]:
        rows = self.list_merge(user_id)
        with self._lock:
            self.db.execute("DELETE FROM merge_queue WHERE user_id=?", (user_id,))
            self.db.commit()
        return [r["path"] for r in rows]

    def add_image(self, user_id: int, path: str) -> int:
        with self._lock:
            self.db.execute(
                "INSERT INTO image_set (user_id, path, added_at) VALUES (?, ?, ?)",
                (user_id, path, time.time()),
            )
            self.db.commit()
            return self.db.execute(
                "SELECT COUNT(*) c FROM image_set WHERE user_id=?", (user_id,)
            ).fetchone()["c"]

    def list_images(self, user_id: int) -> list[str]:
        with self._lock:
            rows = self.db.execute(
                "SELECT path FROM image_set WHERE user_id=? ORDER BY added_at",
                (user_id,),
            ).fetchall()
            return [r["path"] for r in rows]

    def clear_images(self, user_id: int) -> list[str]:
        paths = self.list_images(user_id)
        with self._lock:
            self.db.execute("DELETE FROM image_set WHERE user_id=?", (user_id,))
            self.db.commit()
        return paths

    # -- events (funnel logging) -------------------------------------------
    def log_event(self, user_id: int, event_type: str, detail: str = "") -> None:
        """Append one funnel event. detail carries the conversion action
        (e.g. 'to_pdf') or the pack id ('power') where relevant."""
        with self._lock:
            self.db.execute(
                "INSERT INTO events (user_id, ts, type, detail) VALUES (?, ?, ?, ?)",
                (user_id, time.time(), event_type, detail),
            )
            self.db.commit()

    def event_summary(self, since: float | None = None) -> dict:
        """Aggregate counters for reports: users, conversions by action,
        limit hits, invoice opens, payments (count + stars)."""
        with self._lock:
            users = self.db.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
            where, params = "", ()
            if since is not None:
                where, params = " WHERE ts >= ?", (since,)
            by_type: dict[str, int] = {}
            started: dict[str, int] = {}
            done: dict[str, int] = {}
            for row in self.db.execute(
                f"SELECT type, detail, COUNT(*) c FROM events{where}"
                " GROUP BY type, detail",
                params,
            ):
                by_type[row["type"]] = by_type.get(row["type"], 0) + row["c"]
                if row["type"] == EVENT_CONVERSION_STARTED:
                    started[row["detail"]] = row["c"]
                elif row["type"] == EVENT_CONVERSION_DONE:
                    done[row["detail"]] = row["c"]
            pay = self.db.execute(
                "SELECT COUNT(*) c, COALESCE(SUM(stars), 0) s FROM payments"
            ).fetchone()
            return {
                "users": users,
                "conversions_started": started,
                "conversions_started_total": sum(started.values()),
                "conversions_done": done,
                "conversions_done_total": sum(done.values()),
                "conversions_failed": by_type.get(EVENT_CONVERSION_FAILED, 0),
                "limit_reached": by_type.get(EVENT_LIMIT_REACHED, 0),
                "invoice_opened": by_type.get(EVENT_INVOICE_OPENED, 0),
                "payments": pay["c"],
                "stars_total": pay["s"],
            }

    # -- pending-file expiry -------------------------------------------------
    def purge_expired(self, max_age_seconds: float = PENDING_MAX_AGE_SECONDS,
                      now: float | None = None) -> list[str]:
        """Delete pending/merge/image_set rows older than max_age_seconds.

        Returns the disk paths that belonged to the deleted rows so the
        caller can remove the files. Rows are deleted even if a file is
        already gone from disk (path is still returned; removal is
        best-effort on the caller's side).
        """
        cutoff = (time.time() if now is None else now) - max_age_seconds
        paths: list[str] = []
        with self._lock:
            for table, ts_col in (
                ("pending_files", "created_at"),
                ("merge_queue", "added_at"),
                ("image_set", "added_at"),
            ):
                rows = self.db.execute(
                    f"SELECT path FROM {table} WHERE {ts_col} < ?", (cutoff,)
                ).fetchall()
                paths.extend(r["path"] for r in rows)
                self.db.execute(
                    f"DELETE FROM {table} WHERE {ts_col} < ?", (cutoff,)
                )
            self.db.commit()
        # A path can be referenced twice in theory; de-dupe, keep order.
        return list(dict.fromkeys(paths))

    def pending_counts(self) -> dict:
        with self._lock:
            return {
                table: self.db.execute(
                    f"SELECT COUNT(*) c FROM {table}"
                ).fetchone()["c"]
                for table in ("pending_files", "merge_queue", "image_set")
            }

    # -- meta ---------------------------------------------------------------
    def get_meta(self, key: str, default: str = "") -> str:
        with self._lock:
            row = self.db.execute(
                "SELECT value FROM meta WHERE key=?", (key,)
            ).fetchone()
            return row["value"] if row else default

    def set_meta(self, key: str, value: str) -> None:
        with self._lock:
            self.db.execute(
                "INSERT INTO meta (key, value) VALUES (?, ?)"
                " ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, value),
            )
            self.db.commit()

    def close(self) -> None:
        with self._lock:
            self.db.close()
