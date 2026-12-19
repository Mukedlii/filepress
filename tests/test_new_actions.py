"""App-level tests for the three new conversions (OCR, background
removal, PDF -> DOCX) through FilePressApp with the FakeAPI: buttons are
offered, quota is consumed exactly once, and outputs are delivered.
"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_fixtures  # noqa: E402
from bot import convert  # noqa: E402
from bot.app import FilePressApp  # noqa: E402
from bot.store import Store  # noqa: E402
from fakeapi import FakeAPI  # noqa: E402

FIX = make_fixtures.make()
_uid = [1000]


def upd(**kw):
    _uid[0] += 1
    return {"update_id": _uid[0], **kw}


def msg(user, **kw):
    m = {"message_id": _uid[0], "chat": {"id": user}, "from": {"id": user}}
    m.update(kw)
    return upd(message=m)


def cb(user, data):
    _uid[0] += 1
    return upd(callback_query={
        "id": f"cb{_uid[0]}", "from": {"id": user},
        "message": {"chat": {"id": user}}, "data": data})


def find_callback(api, action):
    """Return the callback_data for `action` from the last keyboard sent."""
    markup = api.messages[-1]["markup"]
    for row in markup["inline_keyboard"]:
        for btn in row:
            if btn["callback_data"].endswith(":" + action):
                return btn["callback_data"]
    raise AssertionError(f"no button for action {action}: {markup}")


def button_labels(api):
    markup = api.messages[-1]["markup"]
    return [b["text"] for row in markup["inline_keyboard"] for b in row]


class NewActionTests(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        self.store = Store(self.db_path)
        self.workdir = tempfile.mkdtemp(prefix="fp-app-test-")

    def tearDown(self):
        self.store.close()
        os.unlink(self.db_path)

    def make_app(self, fixture_name):
        api = FakeAPI(os.path.join(FIX, fixture_name))
        return FilePressApp(api, self.store, workdir=self.workdir), api

    @unittest.skipUnless(convert.tesseract_available(), "tesseract not available")
    def test_ocr_action_sends_txt_and_message_and_consumes_quota(self):
        user = 2001
        app, api = self.make_app("ocr-text.png")
        app.handle_update(msg(user, photo=[{"file_id": "p1", "file_size": 9000}]))
        self.assertIn("🔤 To Text (OCR)", button_labels(api))
        app.handle_update(cb(user, find_callback(api, "to_text")))
        self.assertEqual(len(api.documents), 1)
        self.assertTrue(api.documents[0]["path"].endswith(".txt"))
        inline = [m for m in api.messages if m["text"].startswith("📝 Text found")]
        self.assertEqual(len(inline), 1)
        self.assertIn("FilePress", inline[0]["text"])
        self.assertEqual(self.store.quota_status(user)["free_left"], 2)

    @unittest.skipUnless(convert.REMBG_SUPPORTED, "rembg not installed")
    def test_remove_bg_action_sends_png_and_consumes_quota(self):
        user = 2002
        app, api = self.make_app("portrait.jpg")
        app.handle_update(msg(user, photo=[{"file_id": "p2", "file_size": 9000}]))
        self.assertIn("🎭 Remove background", button_labels(api))
        app.handle_update(cb(user, find_callback(api, "remove_bg")))
        self.assertEqual(len(api.documents), 1)
        self.assertEqual(api.documents[0]["head"][:4], b"\x89PNG")
        self.assertEqual(self.store.quota_status(user)["free_left"], 2)

    @unittest.skipUnless(convert.PDF2DOCX_SUPPORTED, "pdf2docx not installed")
    def test_pdf_to_docx_action_sends_docx_and_consumes_quota(self):
        user = 2003
        app, api = self.make_app("doc5.pdf")
        app.handle_update(msg(user, document={
            "file_id": "d1", "file_name": "doc5.pdf", "file_size": 2000,
            "mime_type": "application/pdf"}))
        self.assertIn("📝 To Word (.docx)", button_labels(api))
        app.handle_update(cb(user, find_callback(api, "to_docx")))
        self.assertEqual(len(api.documents), 1)
        self.assertEqual(api.documents[0]["head"][:2], b"PK")  # docx is a zip
        self.assertEqual(self.store.quota_status(user)["free_left"], 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
