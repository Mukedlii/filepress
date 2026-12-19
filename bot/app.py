"""FilePress update-handling core.

Transport-agnostic: it talks to a TelegramAPI-shaped object, so the same
code runs against the live API, a mocked API in tests, and the dry-run
harness. All user-facing text is English.
"""
from __future__ import annotations

import os
import shutil
import tempfile
import time

from . import convert
from .store import PACKS, Store

MAX_FILE_BYTES = 20 * 1024 * 1024  # Telegram Bot API download limit
VIDEO_OK = convert.ffmpeg_available()

START_TEXT = (
    "📄 FilePress — drop a file, get it back converted.\n\n"
    "Send me a photo, image, PDF or video and pick what to do:\n"
    "• Images → PDF, JPG, PNG, compressed, text (OCR), background removed\n"
    "• PDFs → merge, split, page images, Word (.docx)\n"
    "• Videos → MP3 audio, compressed video\n\n"
    "Free: 3 conversions a day.\n"
    "⭐ Day Pass — 100 Stars: unlimited for 24 hours\n"
    "⭐ Power Pack — 300 Stars: 100 conversions, never expires\n\n"
    "Commands: /balance — your credits · /buy — get more · /done — merge queued PDFs"
)

BUY_TEXT = (
    "⭐ Get more conversions:\n\n"
    "Day Pass — 100 Stars\nUnlimited conversions for 24 hours.\n\n"
    "Power Pack — 300 Stars\n100 conversions, never expires."
)

NO_QUOTA_TEXT = (
    "You've used today's 3 free conversions and have no credits left.\n"
    "Get a Day Pass (100 ⭐) or a Power Pack (300 ⭐) with /buy."
)


def _kb(rows: list[list[tuple[str, str]]]) -> dict:
    return {
        "inline_keyboard": [
            [{"text": text, "callback_data": data} for text, data in row] for row in rows
        ]
    }


class FilePressApp:
    def __init__(self, api, store: Store, workdir: str | None = None):
        self.api = api
        self.store = store
        self.workdir = workdir or tempfile.mkdtemp(prefix="filepress-")

    # ------------------------------------------------------------------
    def handle_update(self, update: dict) -> None:
        if "pre_checkout_query" in update:
            self._on_pre_checkout(update["pre_checkout_query"])
        elif "callback_query" in update:
            self._on_callback(update["callback_query"])
        elif "message" in update:
            self._on_message(update["message"])

    # -- messages ---------------------------------------------------------
    def _on_message(self, msg: dict) -> None:
        chat_id = msg["chat"]["id"]
        user_id = msg["from"]["id"]

        if "successful_payment" in msg:
            self._on_payment(chat_id, user_id, msg["successful_payment"])
            return

        text = (msg.get("text") or "").strip()
        if text.startswith("/start"):
            self.api.send_message(chat_id, START_TEXT)
            return
        if text.startswith("/balance"):
            self.api.send_message(chat_id, self._balance_text(user_id))
            return
        if text.startswith("/buy"):
            self._send_buy(chat_id)
            return
        if text.startswith("/done"):
            self._do_merge(chat_id, user_id)
            return
        if text.startswith("/cancel"):
            self._cleanup_user_files(user_id)
            self.store.clear_merge(user_id)
            self.store.clear_images(user_id)
            self.api.send_message(chat_id, "Cleared your queued files.")
            return

        file_info = self._extract_file(msg)
        if file_info is not None:
            self._on_file(chat_id, user_id, file_info)
            return

        if text:
            self.api.send_message(
                chat_id, "Send me a file (image, PDF or video) and I'll convert it. /start for details."
            )

    def _extract_file(self, msg: dict) -> dict | None:
        """Return {file_id, size, name, kind} for a photo/document, else None."""
        if "photo" in msg and msg["photo"]:
            biggest = max(msg["photo"], key=lambda p: p.get("file_size", 0))
            return {
                "file_id": biggest["file_id"],
                "size": biggest.get("file_size", 0),
                "name": f"photo-{int(time.time())}.jpg",
                "kind": "image",
            }
        doc = msg.get("document")
        if not doc:
            return None
        name = doc.get("file_name") or "file"
        ext = os.path.splitext(name)[1].lower()
        mime = (doc.get("mime_type") or "").lower()
        if ext in convert.IMAGE_EXTS or mime.startswith("image/"):
            kind = "image"
        elif ext == ".pdf" or mime == "application/pdf":
            kind = "pdf"
        elif ext in (".mp4", ".mov", ".mkv", ".webm", ".avi") or mime.startswith("video/"):
            kind = "video"
        else:
            return {"unsupported": True, "name": name}
        return {
            "file_id": doc["file_id"],
            "size": doc.get("file_size", 0),
            "name": name,
            "kind": kind,
        }

    def _on_file(self, chat_id: int, user_id: int, info: dict) -> None:
        if info.get("unsupported"):
            self.api.send_message(
                chat_id,
                f"Sorry, I can't convert {info['name']} yet. I handle images, PDFs and videos.",
            )
            return
        if info["size"] and info["size"] > MAX_FILE_BYTES:
            self.api.send_message(
                chat_id, "That file is over 20 MB — Telegram won't let me download it. Try a smaller one."
            )
            return

        user_dir = os.path.join(self.workdir, str(user_id))
        os.makedirs(user_dir, exist_ok=True)
        ext = os.path.splitext(info["name"])[1].lower() or ".bin"
        dest = os.path.join(user_dir, f"in-{int(time.time() * 1000)}{ext}")
        remote = self.api.get_file_path(info["file_id"])
        self.api.download(remote, dest)

        pid = self.store.add_pending(user_id, dest, info["kind"], info["name"])
        if info["kind"] == "image":
            rows = [
                [("📄 To PDF", f"act:{pid}:to_pdf"), ("🖼 To JPG", f"act:{pid}:to_jpg")],
                [("🖼 To PNG", f"act:{pid}:to_png"), ("🗜 Compress", f"act:{pid}:compress")],
            ]
            extra = []
            if convert.tesseract_available():
                extra.append(("🔤 To Text (OCR)", f"act:{pid}:to_text"))
            if convert.REMBG_SUPPORTED:
                extra.append(("🎭 Remove background", f"act:{pid}:remove_bg"))
            if extra:
                rows.append(extra)
            rows.append([("➕ Add to PDF set", f"act:{pid}:add_set")])
            set_count = len(self.store.list_images(user_id))
            if set_count:
                rows.append([(f"📚 Build PDF from set ({set_count} waiting)", "act:0:build_set")])
            self.api.send_message(chat_id, f"Got your image ({info['name']}). What should I do with it?", _kb(rows))
        elif info["kind"] == "pdf":
            pages = convert.pdf_page_count(dest)
            rows = [
                [("➕ Add to merge queue", f"act:{pid}:add_merge")],
                [
                    ("✂️ First 3 pages", f"act:{pid}:split3"),
                    ("✂️ First 5 pages", f"act:{pid}:split5"),
                    ("✂️ First 10 pages", f"act:{pid}:split10"),
                ],
                [("🖼 Pages to JPG", f"act:{pid}:to_jpg")],
            ]
            if convert.PDF2DOCX_SUPPORTED:
                rows.append([("📝 To Word (.docx)", f"act:{pid}:to_docx")])
            queued = len(self.store.list_merge(user_id))
            if queued:
                rows.append([(f"🧩 Merge now ({queued} queued + this one)", f"act:{pid}:merge_now")])
            self.api.send_message(
                chat_id, f"Got your PDF ({pages} pages). What should I do with it?", _kb(rows)
            )
        elif info["kind"] == "video":
            if not VIDEO_OK:
                self._remove(dest)
                self.store.drop_pending(pid)
                self.api.send_message(chat_id, "Video conversion isn't available right now. Images and PDFs work fine.")
                return
            rows = [
                [("🎵 Extract MP3", f"act:{pid}:to_mp3"), ("🗜 Compress video", f"act:{pid}:compress_video")],
            ]
            self.api.send_message(chat_id, f"Got your video ({info['name']}). What should I do with it?", _kb(rows))

    # -- callbacks ----------------------------------------------------------
    def _on_callback(self, cq: dict) -> None:
        user_id = cq["from"]["id"]
        chat_id = cq["message"]["chat"]["id"]
        data = cq.get("data") or ""
        self.api.answer_callback_query(cq["id"])

        if data.startswith("buy:"):
            pack_id = data.split(":", 1)[1]
            pack = PACKS.get(pack_id)
            if pack:
                self.api.send_invoice(
                    chat_id,
                    pack["title"],
                    pack["description"],
                    pack_id,
                    pack["label"],
                    pack["stars"],
                )
            return

        if not data.startswith("act:"):
            return
        _, pid, action = data.split(":", 2)

        if action == "build_set":
            self._build_image_set(chat_id, user_id)
            return

        pending = self.store.get_pending(pid, user_id)
        if pending is None:
            self.api.send_message(chat_id, "That file has expired. Please send it again.")
            return
        path, kind = pending["path"], pending["kind"]

        if action == "add_set":
            n = self.store.add_image(user_id, path)
            self.store.drop_pending(pid)  # path now owned by the set
            self.api.send_message(
                chat_id,
                f"Added to your PDF set ({n} image{'s' if n != 1 else ''}). "
                "Send more images, or tap “Build PDF from set”.",
                _kb([[(f"📚 Build PDF from set ({n})", "act:0:build_set")]]),
            )
            return
        if action == "add_merge":
            n = self.store.add_merge(user_id, path, pending["orig_name"])
            self.store.drop_pending(pid)  # path now owned by the queue
            self.api.send_message(
                chat_id,
                f"Added to the merge queue ({n} PDF{'s' if n != 1 else ''}). "
                "Send more PDFs, then use /done to merge them.",
            )
            return
        if action == "merge_now":
            self.store.add_merge(user_id, path, pending["orig_name"])
            self.store.drop_pending(pid)
            self._do_merge(chat_id, user_id)
            return

        # Everything below is a conversion -> quota + rate limit apply.
        if self.store.rate_limited(user_id):
            self.api.send_message(chat_id, "One at a time — give me a couple of seconds.")
            return
        mode = self.store.consume(user_id)
        if mode is None:
            self.api.send_message(chat_id, NO_QUOTA_TEXT)
            return

        out_dir = os.path.join(self.workdir, str(user_id), f"out-{int(time.time() * 1000)}")
        os.makedirs(out_dir, exist_ok=True)
        try:
            outputs = self._run_conversion(action, kind, path, out_dir)
            for out_path, caption in outputs:
                self.api.send_document(chat_id, out_path, caption)
            if action == "to_text" and outputs:
                # Short OCR results are also shown inline as a message.
                try:
                    with open(outputs[0][0], encoding="utf-8") as fh:
                        text = fh.read().strip()
                except OSError:
                    text = ""
                if 0 < len(text) <= 1000:
                    self.api.send_message(chat_id, f"📝 Text found in your image:\n\n{text}")
        except convert.ConversionError as exc:
            self.store.refund(user_id, mode)
            self.api.send_message(chat_id, f"Sorry, that conversion failed: {exc}")
        finally:
            self._remove(path)
            self.store.drop_pending(pid)
            shutil.rmtree(out_dir, ignore_errors=True)

    def _run_conversion(self, action: str, kind: str, path: str, out_dir: str) -> list[tuple[str, str]]:
        stem = "filepress"
        if action == "to_pdf":
            out = os.path.join(out_dir, f"{stem}.pdf")
            convert.image_to_pdf([path], out)
            return [(out, "Here's your PDF 📄")]
        if action == "to_jpg" and kind == "image":
            out = os.path.join(out_dir, f"{stem}.jpg")
            convert.convert_image_format(path, out, "jpg")
            return [(out, "Here's your JPG 🖼")]
        if action == "to_png":
            out = os.path.join(out_dir, f"{stem}.png")
            convert.convert_image_format(path, out, "png")
            return [(out, "Here's your PNG 🖼")]
        if action == "compress" and kind == "image":
            out = os.path.join(out_dir, f"{stem}-compressed.jpg")
            convert.compress_image(path, out)
            return [(out, "Compressed 🗜")]
        if action.startswith("split"):
            n = int(action.removeprefix("split"))
            out = os.path.join(out_dir, f"{stem}-first-{n}-pages.pdf")
            convert.split_pdf_first_n(path, out, n)
            return [(out, f"First {n} pages ✂️")]
        if action == "to_jpg" and kind == "pdf":
            pages_dir = os.path.join(out_dir, "pages")
            pages = convert.pdf_to_jpgs(path, pages_dir, max_pages=10)
            return [(p, f"Page {i + 1} 🖼") for i, p in enumerate(pages)]
        if action == "to_docx" and kind == "pdf":
            out = os.path.join(out_dir, f"{stem}.docx")
            convert.pdf_to_docx(path, out)
            return [(out, "Here's your Word document 📝")]
        if action == "to_text" and kind == "image":
            out = os.path.join(out_dir, f"{stem}.txt")
            convert.image_to_text_file(path, out)
            return [(out, "Extracted text 🔤")]
        if action == "remove_bg" and kind == "image":
            out = os.path.join(out_dir, f"{stem}-no-bg.png")
            convert.remove_background(path, out)
            return [(out, "Background removed 🎭")]
        if action == "to_mp3":
            out = os.path.join(out_dir, f"{stem}.mp3")
            convert.video_to_mp3(path, out)
            return [(out, "Here's your MP3 🎵")]
        if action == "compress_video":
            out = os.path.join(out_dir, f"{stem}-compressed.mp4")
            convert.compress_video(path, out)
            return [(out, "Compressed video 🗜")]
        raise convert.ConversionError(f"unknown action {action} for {kind}")

    def _build_image_set(self, chat_id: int, user_id: int) -> None:
        paths = self.store.list_images(user_id)
        if not paths:
            self.api.send_message(chat_id, "Your PDF set is empty. Send an image and tap “Add to PDF set”.")
            return
        if self.store.rate_limited(user_id):
            self.api.send_message(chat_id, "One at a time — give me a couple of seconds.")
            return
        mode = self.store.consume(user_id)
        if mode is None:
            self.api.send_message(chat_id, NO_QUOTA_TEXT)
            return
        out = os.path.join(self.workdir, str(user_id), f"set-{int(time.time() * 1000)}.pdf")
        try:
            convert.image_to_pdf(paths, out)
            self.api.send_document(chat_id, out, f"Your PDF from {len(paths)} images 📚")
        except convert.ConversionError as exc:
            self.store.refund(user_id, mode)
            self.api.send_message(chat_id, f"Sorry, that failed: {exc}")
        finally:
            for p in self.store.clear_images(user_id):
                self._remove(p)
            self._remove(out)

    def _do_merge(self, chat_id: int, user_id: int) -> None:
        rows = self.store.list_merge(user_id)
        if len(rows) < 2:
            self.api.send_message(
                chat_id,
                f"You have {len(rows)} PDF(s) in the merge queue — send at least 2, then /done.",
            )
            return
        if self.store.rate_limited(user_id):
            self.api.send_message(chat_id, "One at a time — give me a couple of seconds.")
            return
        mode = self.store.consume(user_id)
        if mode is None:
            self.api.send_message(chat_id, NO_QUOTA_TEXT)
            return
        out = os.path.join(self.workdir, str(user_id), f"merged-{int(time.time() * 1000)}.pdf")
        try:
            convert.merge_pdfs([r["path"] for r in rows], out)
            self.api.send_document(chat_id, out, f"Merged {len(rows)} PDFs 🧩")
        except convert.ConversionError as exc:
            self.store.refund(user_id, mode)
            self.api.send_message(chat_id, f"Sorry, the merge failed: {exc}")
        finally:
            for p in self.store.clear_merge(user_id):
                self._remove(p)
            self._remove(out)

    # -- payments -------------------------------------------------------------
    def _send_buy(self, chat_id: int) -> None:
        rows = [
            [("⭐ Day Pass — 100 Stars", "buy:daypass")],
            [("⭐ Power Pack — 300 Stars", "buy:power")],
        ]
        self.api.send_message(chat_id, BUY_TEXT, _kb(rows))

    def _on_pre_checkout(self, query: dict) -> None:
        pack_id = query.get("invoice_payload")
        if pack_id in PACKS and query.get("currency") == "XTR":
            self.api.answer_pre_checkout_query(query["id"], True)
        else:
            self.api.answer_pre_checkout_query(
                query["id"], False, "Unknown item. Please try /buy again."
            )

    def _on_payment(self, chat_id: int, user_id: int, payment: dict) -> None:
        pack_id = payment.get("invoice_payload")
        charge_id = payment.get("telegram_payment_charge_id")
        if pack_id not in PACKS or not charge_id:
            return
        credited = self.store.credit_pack(user_id, pack_id, charge_id)
        if credited:
            self.api.send_message(
                chat_id,
                f"Payment received — thank you! 🎉\n{self._balance_text(user_id)}",
            )
        # Duplicate delivery: credit_pack returned False; stay silent so the
        # user is never told twice (and never credited twice).

    # -- helpers ----------------------------------------------------------------
    def _balance_text(self, user_id: int) -> str:
        q = self.store.quota_status(user_id)
        lines = ["💳 Your FilePress balance:"]
        if q["day_pass_active"]:
            until = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(q["day_pass_until"]))
            lines.append(f"• Day Pass active until {until} — unlimited conversions")
        lines.append(f"• Power Pack credits: {q['power_credits']}")
        lines.append(f"• Free conversions left today: {q['free_left']} of 3")
        return "\n".join(lines)

    def _cleanup_user_files(self, user_id: int) -> None:
        user_dir = os.path.join(self.workdir, str(user_id))
        shutil.rmtree(user_dir, ignore_errors=True)

    @staticmethod
    def _remove(path: str) -> None:
        try:
            os.remove(path)
        except OSError:
            pass
