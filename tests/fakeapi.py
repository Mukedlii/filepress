"""Fake Telegram API for tests and the dry-run.

Implements exactly the surface FilePressApp uses, records everything the
bot "sends", and serves fixture files for downloads.
"""
from __future__ import annotations

import os
import shutil


class FakeAPI:
    def __init__(self, download_source: str):
        self.download_source = download_source
        self.messages: list[dict] = []      # send_message calls
        self.documents: list[dict] = []     # send_document calls
        self.invoices: list[dict] = []      # send_invoice calls
        self.pre_checkout: list[dict] = []  # answer_pre_checkout_query calls
        self.callback_answers: list[str] = []

    def send_message(self, chat_id, text, reply_markup=None):
        self.messages.append({"chat_id": chat_id, "text": text, "markup": reply_markup})
        return {"message_id": len(self.messages)}

    def send_document(self, chat_id, path, caption=None):
        assert os.path.exists(path), f"bot tried to send missing file {path}"
        with open(path, "rb") as fh:
            head = fh.read(8)
        self.documents.append(
            {"chat_id": chat_id, "path": path, "caption": caption, "head": head,
             "size": os.path.getsize(path)}
        )
        return {"message_id": 1000 + len(self.documents)}

    def send_invoice(self, chat_id, title, description, payload, label, stars):
        self.invoices.append(
            {"chat_id": chat_id, "title": title, "description": description,
             "payload": payload, "label": label, "stars": stars}
        )
        return {"message_id": 2000 + len(self.invoices)}

    def answer_pre_checkout_query(self, query_id, ok, error=None):
        self.pre_checkout.append({"id": query_id, "ok": ok, "error": error})
        return {}

    def answer_callback_query(self, query_id, text=None):
        self.callback_answers.append(query_id)
        return {}

    def get_file_path(self, file_id):
        return f"fake/{file_id}"

    def download(self, file_path, dest):
        shutil.copyfile(self.download_source, dest)
        return dest
