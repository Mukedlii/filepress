"""E-book -> PDF tests: routing, store catalog/credits, paid flow,
failure-after-payment compensation, oversize rejection, owner exemption,
and real conversions of every shipped format."""
import os
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_fixtures  # noqa: E402
from bot import convert, ebook  # noqa: E402
from bot.app import FilePressApp  # noqa: E402
from bot.store import PACKS, Store  # noqa: E402
from fakeapi import FakeAPI  # noqa: E402

FIX = make_fixtures.make()
CHAT = 888
USER = 888


def msg(text=None, **kw):
    m = {"message_id": 1, "chat": {"id": CHAT}, "from": {"id": USER}}
    if text is not None:
        m["text"] = text
    m.update(kw)
    return {"update_id": 1, "message": m}


def doc_update(name, size=5000, file_id="f1"):
    return msg(document={"file_id": file_id, "file_name": name, "file_size": size})


def callback(pid, action):
    return {
        "update_id": 9,
        "callback_query": {
            "id": "cb", "from": {"id": USER},
            "message": {"chat": {"id": CHAT}}, "data": f"act:{pid}:{action}",
        },
    }


class RoutingTests(unittest.TestCase):
    def test_extract_file_detects_ebook_formats(self):
        app = FilePressApp.__new__(FilePressApp)
        for name in ("b.epub", "b.mobi", "b.azw", "b.azw3", "b.fb2", "b.cbz"):
            info = app._extract_file(
                {"document": {"file_id": "x", "file_name": name, "file_size": 10}}
            )
            self.assertEqual(info["kind"], "ebook", name)

    def test_unknown_ext_rejected_by_converter(self):
        with self.assertRaises(convert.ConversionError):
            ebook.ebook_to_pdf("/tmp/whatever.xyz", "/tmp/out.pdf")

    def test_supported_exts_cover_all_six_when_calibre_present(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        exts = ebook.supported_exts()
        self.assertTrue({".epub", ".fb2", ".cbz"} <= exts)
        if ebook.calibre_available():
            self.assertTrue({".mobi", ".azw", ".azw3"} <= exts)


class ConversionProofTests(unittest.TestCase):
    """Real conversions of the sample book in every shipped format."""

    def _convert(self, name):
        src = os.path.join(FIX, name)
        if not os.path.exists(src):
            self.skipTest(f"fixture {name} not generated")
        out = os.path.join(tempfile.mkdtemp(), "out.pdf")
        ebook.ebook_to_pdf(src, out)
        self.assertGreater(os.path.getsize(out), 1000)
        return out

    def test_epub(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        out = self._convert("sample.epub")
        self.assertGreaterEqual(convert.pdf_page_count(out), 4)
        from pypdf import PdfReader

        text = "".join(p.extract_text() or "" for p in PdfReader(out).pages)
        self.assertIn("quick brown fox", text)

    def test_fb2(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        out = self._convert("sample.fb2")
        self.assertGreaterEqual(convert.pdf_page_count(out), 4)

    def test_cbz(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        out = self._convert("sample.cbz")
        self.assertEqual(convert.pdf_page_count(out), 3)

    def test_kindle_formats(self):
        if not ebook.calibre_available():
            self.skipTest("calibre not available")
        for name in ("sample.mobi", "sample.azw", "sample.azw3"):
            out = self._convert(name)
            self.assertGreaterEqual(convert.pdf_page_count(out), 4, name)


class StoreCatalogTests(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        self.store = Store(self.db_path)

    def tearDown(self):
        self.store.close()
        os.unlink(self.db_path)

    def test_pack_catalog(self):
        pack = PACKS["ebook"]
        self.assertEqual(pack["stars"], 30)
        self.assertEqual(pack["kind"], "ebook")
        self.assertEqual(pack["amount"], 1)

    def test_credit_pack_grants_one_credit_once(self):
        self.assertTrue(self.store.credit_pack(USER, "ebook", "charge-1"))
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 1)
        # Duplicate delivery of the same charge: no second credit.
        self.assertFalse(self.store.credit_pack(USER, "ebook", "charge-1"))
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 1)

    def test_consume_and_grant_roundtrip(self):
        self.assertFalse(self.store.consume_ebook_credit(USER))
        self.store.grant_ebook_credit(USER)
        self.assertTrue(self.store.consume_ebook_credit(USER))
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 0)

    def test_old_db_without_column_is_migrated(self):
        fd, path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        db = sqlite3.connect(path)
        db.execute(
            "CREATE TABLE users (user_id INTEGER PRIMARY KEY,"
            " day_pass_until REAL NOT NULL DEFAULT 0,"
            " power_credits INTEGER NOT NULL DEFAULT 0,"
            " free_date TEXT NOT NULL DEFAULT '',"
            " free_used INTEGER NOT NULL DEFAULT 0,"
            " last_action REAL NOT NULL DEFAULT 0,"
            " created_at REAL NOT NULL DEFAULT 0)"
        )
        db.commit()
        db.close()
        store = Store(path)
        try:
            self.assertEqual(store.quota_status(USER)["ebook_credits"], 0)
        finally:
            store.close()
            os.unlink(path)


class PaidFlowTests(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        self.store = Store(self.db_path)
        self.api = FakeAPI(os.path.join(FIX, "sample.epub"))
        self.workdir = tempfile.mkdtemp(prefix="fp-ebook-")
        self.app = FilePressApp(self.api, self.store, workdir=self.workdir)

    def tearDown(self):
        self.store.close()
        os.unlink(self.db_path)

    def _send_book(self, name="book.epub"):
        self.app.handle_update(doc_update(name))
        last = self.api.messages[-1]
        data = last["markup"]["inline_keyboard"][0][0]["callback_data"]
        return data.split(":")[1]

    def _pay(self, charge="charge-ebook-1"):
        payment = {"currency": "XTR", "total_amount": 30,
                   "invoice_payload": "ebook",
                   "telegram_payment_charge_id": charge}
        self.app.handle_update(msg(successful_payment=payment))

    def test_tap_without_credit_sends_30_star_invoice(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        pid = self._send_book()
        self.app.handle_update(callback(pid, "ebook_pdf"))
        self.assertEqual(len(self.api.invoices), 1)
        inv = self.api.invoices[0]
        self.assertEqual(inv["payload"], "ebook")
        self.assertEqual(inv["stars"], 30)
        self.assertEqual(self.api.documents, [])

    def test_payment_with_pending_book_auto_converts(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        pid = self._send_book()
        self.app.handle_update(callback(pid, "ebook_pdf"))  # -> invoice
        self._pay()
        self.assertEqual(len(self.api.documents), 1)
        self.assertEqual(self.api.documents[0]["head"][:4], b"%PDF")
        # The paid credit was spent on the conversion.
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 0)

    def test_payment_without_pending_book_banks_credit(self):
        self._pay()
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 1)
        self.assertEqual(self.api.documents, [])

    def test_failed_conversion_after_payment_restores_credit(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        pid = self._send_book()
        self.app.handle_update(callback(pid, "ebook_pdf"))  # -> invoice
        original = ebook.ebook_to_pdf

        def boom(src, out):
            raise convert.ConversionError("synthetic failure")

        ebook.ebook_to_pdf = boom
        try:
            self._pay()
        finally:
            ebook.ebook_to_pdf = original
        self.assertEqual(self.api.documents, [])
        # User keeps the paid credit — Stars are never lost silently.
        self.assertEqual(self.store.quota_status(USER)["ebook_credits"], 1)
        texts = [m["text"] for m in self.api.messages]
        self.assertTrue(any("credit is back" in t for t in texts), texts)

    def test_oversize_ebook_rejected_before_payment(self):
        self.app.handle_update(doc_update("huge.epub", size=21 * 1024 * 1024))
        self.assertIn("over 20 MB", self.api.messages[-1]["text"])
        self.assertEqual(self.api.invoices, [])
        self.assertEqual(self.store.pending_counts()["pending_files"], 0)

    def test_owner_converts_free(self):
        if not ebook.EBOOK_SUPPORTED:
            self.skipTest("ebook stack not installed")
        import bot.store as store_mod

        old = store_mod.OWNER_IDS
        store_mod.OWNER_IDS = old | {USER}
        try:
            pid = self._send_book()
            self.app.handle_update(callback(pid, "ebook_pdf"))
        finally:
            store_mod.OWNER_IDS = old
        self.assertEqual(self.api.invoices, [])
        self.assertEqual(len(self.api.documents), 1)
        self.assertEqual(self.api.documents[0]["head"][:4], b"%PDF")


if __name__ == "__main__":
    unittest.main(verbosity=2)
