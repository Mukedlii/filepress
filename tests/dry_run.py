"""Dry-run: a full scripted FilePress conversation against a mocked
Telegram API (no real bot token). Prints a transcript and asserts the
final state. Run:  .venv/bin/python tests/dry_run.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_fixtures  # noqa: E402
from bot.app import FilePressApp  # noqa: E402
from bot.store import Store  # noqa: E402
from fakeapi import FakeAPI  # noqa: E402

FIX = make_fixtures.make()
CHAT = USER = 1001
_uid = [0]


def upd(**kw):
    _uid[0] += 1
    return {"update_id": _uid[0], **kw}


def msg(text=None, **kw):
    m = {"message_id": _uid[0], "chat": {"id": CHAT}, "from": {"id": USER}}
    if text is not None:
        m["text"] = text
    m.update(kw)
    return upd(message=m)


def cb(data):
    return upd(callback_query={
        "id": f"cb{_uid[0]}", "from": {"id": USER},
        "message": {"chat": {"id": CHAT}}, "data": data})


def show(api, since_msg, since_doc, since_inv):
    for m in api.messages[since_msg:]:
        first = m["text"].split("\n")[0]
        kb = ""
        if m["markup"]:
            labels = [b["text"] for row in m["markup"]["inline_keyboard"] for b in row]
            kb = f"  [buttons: {', '.join(labels)}]"
        print(f"  BOT ➜ {first}{kb}")
    for d in api.documents[since_doc:]:
        print(f"  BOT ➜ 📎 sent file ({d['size']} bytes) — {d['caption']}")
    for inv in api.invoices[since_inv:]:
        print(f"  BOT ➜ ⭐ invoice: {inv['title']} — {inv['stars']} Stars (payload={inv['payload']})")
    return len(api.messages), len(api.documents), len(api.invoices)


def main() -> int:
    fd, db_path = tempfile.mkstemp(suffix=".sqlite3")
    os.close(fd)
    store = Store(db_path)
    api = FakeAPI(os.path.join(FIX, "red.jpg"))
    app = FilePressApp(api, store, workdir=tempfile.mkdtemp(prefix="fp-dry-"))
    counts = (0, 0, 0)

    def step(label, update):
        nonlocal counts
        print(f"USER ➜ {label}")
        app.handle_update(update)
        counts = show(api, *counts)

    step("/start", msg("/start"))

    step("📷 sends a photo",
         msg(photo=[{"file_id": "ph1", "file_size": 12000, "width": 800, "height": 600}]))
    # grab the pending id from the last keyboard
    kb = api.messages[-1]["markup"]["inline_keyboard"]
    pid = kb[0][0]["callback_data"].split(":")[1]
    step("taps 'To PDF'", cb(f"act:{pid}:to_pdf"))

    step("/balance", msg("/balance"))
    step("/buy", msg("/buy"))
    step("taps 'Power Pack — 300 Stars'", cb("buy:power"))

    print("USER ➜ ⭐ pays in Telegram (pre-checkout)")
    app.handle_update(upd(pre_checkout_query={
        "id": "pc1", "from": {"id": USER}, "currency": "XTR",
        "total_amount": 300, "invoice_payload": "power"}))
    print(f"  BOT ➜ pre-checkout answered ok={api.pre_checkout[-1]['ok']}")
    counts = show(api, *counts)

    payment = {"currency": "XTR", "total_amount": 300, "invoice_payload": "power",
               "telegram_payment_charge_id": "dry-charge-1"}
    step("payment succeeds", msg(successful_payment=payment))
    step("payment update delivered AGAIN (duplicate)", msg(successful_payment=payment))
    step("/balance", msg("/balance"))

    q = store.quota_status(USER)
    print("\n--- final state ---")
    print(f"power_credits={q['power_credits']}  free_left={q['free_left']}  "
          f"payments_recorded={store.payment_count()}")
    assert q["power_credits"] == 100, "Power Pack must credit exactly 100, once"
    assert store.payment_count() == 1, "duplicate payment must not double-record"
    assert q["free_left"] == 2, "exactly one free conversion was used (image -> PDF)"
    print("DRY-RUN OK ✅")
    store.close()
    os.unlink(db_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
