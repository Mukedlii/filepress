"""Payment-flow tests: mocked Telegram API + the real API client's wire format."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_fixtures  # noqa: E402
from bot.api import TelegramAPI  # noqa: E402
from bot.app import FilePressApp  # noqa: E402
from bot.store import Store  # noqa: E402
from fakeapi import FakeAPI  # noqa: E402

FIX = make_fixtures.make()
CHAT = 777
USER = 777


def msg(text=None, **kw):
    m = {"message_id": 1, "chat": {"id": CHAT}, "from": {"id": USER}}
    if text is not None:
        m["text"] = text
    m.update(kw)
    return {"update_id": 1, "message": m}


class PaymentFlowTests(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        self.store = Store(self.db_path)
        self.api = FakeAPI(os.path.join(FIX, "red.jpg"))
        self.workdir = tempfile.mkdtemp(prefix="fp-app-")
        self.app = FilePressApp(self.api, self.store, workdir=self.workdir)

    def tearDown(self):
        self.store.close()
        os.unlink(self.db_path)

    def test_start_lists_prices(self):
        self.app.handle_update(msg("/start"))
        text = self.api.messages[-1]["text"]
        self.assertIn("100 Stars", text)
        self.assertIn("300 Stars", text)

    def test_photo_gets_action_keyboard_and_converts(self):
        photo = [{"file_id": "ph1", "file_size": 1000, "width": 10, "height": 10}]
        self.app.handle_update(msg(photo=photo))
        last = self.api.messages[-1]
        self.assertIn("inline_keyboard", last["markup"])
        # Find the pending id from the keyboard callback data.
        data = last["markup"]["inline_keyboard"][0][0]["callback_data"]
        pid = data.split(":")[1]
        cq = {
            "id": "cb1",
            "from": {"id": USER},
            "message": {"chat": {"id": CHAT}},
            "data": f"act:{pid}:to_pdf",
        }
        self.app.handle_update({"update_id": 2, "callback_query": cq})
        self.assertEqual(len(self.api.documents), 1)
        self.assertEqual(self.api.documents[0]["head"][:4], b"%PDF")
        # Free quota was consumed exactly once.
        self.assertEqual(self.store.quota_status(USER)["free_left"], 2)

    def test_buy_invoice_uses_stars_currency_and_empty_provider_token(self):
        captured = {}

        def opener(url, data, headers, timeout):
            captured["url"] = url
            captured["body"] = json.loads(data.decode())
            return json.dumps({"ok": True, "result": {"message_id": 5}}).encode()

        real = TelegramAPI("TESTTOKEN", opener=opener)
        real.send_invoice(CHAT, "FilePress Power Pack", "100 conversions",
                          "power", "Power Pack — 100 conversions", 300)
        body = captured["body"]
        self.assertEqual(body["currency"], "XTR")
        self.assertEqual(body["provider_token"], "")
        self.assertEqual(body["prices"], [{"label": "Power Pack — 100 conversions", "amount": 300}])
        self.assertEqual(body["payload"], "power")

    def test_buy_flow_through_app(self):
        self.app.handle_update(msg("/buy"))
        rows = self.api.messages[-1]["markup"]["inline_keyboard"]
        power_data = rows[1][0]["callback_data"]
        cq = {"id": "cb2", "from": {"id": USER},
              "message": {"chat": {"id": CHAT}}, "data": power_data}
        self.app.handle_update({"update_id": 3, "callback_query": cq})
        self.assertEqual(len(self.api.invoices), 1)
        inv = self.api.invoices[0]
        self.assertEqual(inv["payload"], "power")
        self.assertEqual(inv["stars"], 300)

    def test_pre_checkout_ok_for_valid_payload(self):
        q = {"id": "pc1", "from": {"id": USER}, "currency": "XTR",
             "total_amount": 300, "invoice_payload": "power"}
        self.app.handle_update({"update_id": 4, "pre_checkout_query": q})
        self.assertTrue(self.api.pre_checkout[-1]["ok"])

    def test_pre_checkout_rejects_unknown_payload(self):
        q = {"id": "pc2", "from": {"id": USER}, "currency": "XTR",
             "total_amount": 1, "invoice_payload": "nope"}
        self.app.handle_update({"update_id": 5, "pre_checkout_query": q})
        self.assertFalse(self.api.pre_checkout[-1]["ok"])

    def test_successful_payment_credits_once_even_if_delivered_twice(self):
        payment = {"currency": "XTR", "total_amount": 300,
                   "invoice_payload": "power",
                   "telegram_payment_charge_id": "charge-xyz"}
        self.app.handle_update(msg(successful_payment=payment))
        self.assertEqual(self.store.quota_status(USER)["power_credits"], 100)
        # Telegram re-delivers the same update/payment -> no double credit.
        self.app.handle_update(msg(successful_payment=payment))
        self.assertEqual(self.store.quota_status(USER)["power_credits"], 100)
        self.assertEqual(self.store.payment_count(), 1)

    def test_day_pass_payment_activates_pass(self):
        payment = {"currency": "XTR", "total_amount": 100,
                   "invoice_payload": "daypass",
                   "telegram_payment_charge_id": "charge-day"}
        self.app.handle_update(msg(successful_payment=payment))
        self.assertTrue(self.store.quota_status(USER)["day_pass_active"])

    def test_balance_text(self):
        self.app.handle_update(msg("/balance"))
        self.assertIn("Free conversions left today: 3 of 3", self.api.messages[-1]["text"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
