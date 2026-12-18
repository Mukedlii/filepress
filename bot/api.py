"""Minimal Telegram Bot API client on the standard library only.

The transport is a single callable `opener(url, data, headers, timeout)`
returning raw bytes, so tests and the dry-run can inject a fake transport
and exercise the real client code (including multipart uploads).
"""
from __future__ import annotations

import json
import mimetypes
import os
import urllib.request
import uuid


def _default_opener(url: str, data: bytes | None, headers: dict, timeout: float) -> bytes:
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (fixed host)
        return resp.read()


class TelegramError(Exception):
    pass


class TelegramAPI:
    def __init__(self, token: str, opener=None, base: str = "https://api.telegram.org"):
        self.token = token
        self.base = base.rstrip("/")
        self.opener = opener or _default_opener

    # -- plumbing ---------------------------------------------------------
    def _url(self, method: str) -> str:
        return f"{self.base}/bot{self.token}/{method}"

    def call(self, method: str, params: dict | None = None, timeout: float = 35) -> dict:
        data = None
        headers = {}
        if params is not None:
            data = json.dumps(params).encode()
            headers["Content-Type"] = "application/json"
        raw = self.opener(self._url(method), data, headers, timeout)
        payload = json.loads(raw.decode())
        if not payload.get("ok"):
            raise TelegramError(f"{method} failed: {payload.get('description')}")
        return payload["result"]

    def _multipart(self, method: str, fields: dict, file_field: str, file_path: str) -> dict:
        boundary = "----filepress" + uuid.uuid4().hex
        body = bytearray()
        for name, value in fields.items():
            body += f"--{boundary}\r\n".encode()
            body += f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode()
            body += f"{value}\r\n".encode()
        filename = os.path.basename(file_path)
        ctype = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        body += f"--{boundary}\r\n".encode()
        body += (
            f'Content-Disposition: form-data; name="{file_field}"; '
            f'filename="{filename}"\r\n'
        ).encode()
        body += f"Content-Type: {ctype}\r\n\r\n".encode()
        with open(file_path, "rb") as fh:
            body += fh.read()
        body += f"\r\n--{boundary}--\r\n".encode()
        headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
        raw = self.opener(self._url(method), bytes(body), headers, 120)
        payload = json.loads(raw.decode())
        if not payload.get("ok"):
            raise TelegramError(f"{method} failed: {payload.get('description')}")
        return payload["result"]

    # -- methods the app uses ----------------------------------------------
    def get_updates(self, offset: int, timeout: int = 25) -> list[dict]:
        return self.call(
            "getUpdates",
            {"offset": offset, "timeout": timeout, "allowed_updates": ["message", "callback_query", "pre_checkout_query"]},
            timeout=timeout + 10,
        )

    def send_message(self, chat_id: int, text: str, reply_markup: dict | None = None) -> dict:
        params: dict = {"chat_id": chat_id, "text": text}
        if reply_markup:
            params["reply_markup"] = reply_markup
        return self.call("sendMessage", params)

    def send_document(self, chat_id: int, path: str, caption: str | None = None) -> dict:
        fields: dict = {"chat_id": str(chat_id)}
        if caption:
            fields["caption"] = caption
        return self._multipart("sendDocument", fields, "document", path)

    def send_invoice(
        self,
        chat_id: int,
        title: str,
        description: str,
        payload: str,
        label: str,
        stars: int,
    ) -> dict:
        """Telegram Stars invoice: currency XTR, empty provider token."""
        return self.call(
            "sendInvoice",
            {
                "chat_id": chat_id,
                "title": title,
                "description": description,
                "payload": payload,
                "provider_token": "",
                "currency": "XTR",
                "prices": [{"label": label, "amount": stars}],
            },
        )

    def answer_pre_checkout_query(self, query_id: str, ok: bool, error: str | None = None) -> dict:
        params: dict = {"pre_checkout_query_id": query_id, "ok": ok}
        if error:
            params["error_message"] = error
        return self.call("answerPreCheckoutQuery", params)

    def answer_callback_query(self, query_id: str, text: str | None = None) -> dict:
        params: dict = {"callback_query_id": query_id}
        if text:
            params["text"] = text
        return self.call("answerCallbackQuery", params)

    def get_file_path(self, file_id: str) -> str:
        result = self.call("getFile", {"file_id": file_id})
        return result["file_path"]

    def download(self, file_path: str, dest: str) -> str:
        url = f"{self.base}/file/bot{self.token}/{file_path}"
        raw = self.opener(url, None, {}, 120)
        with open(dest, "wb") as fh:
            fh.write(raw)
        return dest
