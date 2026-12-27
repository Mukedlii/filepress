# FilePress — Telegram file-conversion bot

**Drop a file, get it back converted.** FilePress is a Telegram bot that
converts files in chat and charges for heavy use in **Telegram Stars**
(Telegram's native in-app currency — no payment provider, no checkout
pages, no cards).

**Try it live:**
- Telegram bot: [@FilePressConvert_bot](https://t.me/FilePressConvert_bot)
- Web version (100% in-browser, files never leave your device): [FilePress Web](https://filepress-filepress-web.vercel.app) — free 3 conversions/day, one-time $19 lifetime unlock on [Gumroad](https://mukedliii.gumroad.com/l/eftqe)

## What it does

Send a file, tap a button, get the result back:

| Input | Actions |
|---|---|
| Image (JPG/PNG/WebP/HEIC/BMP/GIF/TIFF, or a Telegram photo) | → PDF · → JPG · → PNG · Compress · Add to a multi-image PDF set |
| Several images | One combined PDF (build from the set) |
| PDF | Add to merge queue (merge with `/done`) · Split (first 3/5/10 pages) · Pages → JPG images (up to 10) |
| Video (MP4/MOV/MKV/WebM/AVI) | Extract MP3 · Compress video (720p, H.264) |
| E-book (EPUB/MOBI/AZW/AZW3/FB2/CBZ) | → print-ready A5 PDF (cover page, chapters, page numbers) — **30 ⭐ per book**, see below |

Limits: max file size 20 MB (Telegram Bot API download limit), one
conversion at a time per user, temp files are always deleted.

## Pricing (Telegram Stars)

- **Free:** 3 conversions per user per day.
- **Day Pass — 50 ⭐:** unlimited conversions for 24 hours.
- **Power Pack — 300 ⭐:** 100 conversions, never expires.
- **E-book → PDF — 30 ⭐ per book:** priced per piece, separate from the
  quota above (passes and free slots do **not** cover e-books, and
  e-book credits cover nothing else). Paying with a book pending starts
  its conversion automatically. If a paid conversion fails, the e-book
  credit is granted straight back — Stars are never lost silently.

Quota order: Day Pass → Power Pack credits → daily free slots. A failed
conversion never consumes quota (automatic refund).

E-book engine: EPUB and FB2 are parsed natively and rendered with
WeasyPrint (the A5 layout proven 2026-12-25); MOBI/AZW/AZW3 go through
Calibre's `ebook-convert` (workspace install in `~/workspace/tools/calibre`,
needs the Qt libs in `~/workspace/tools/qt-libs`) to EPUB first; CBZ
pages are placed one per A5 page. DRM-protected Kindle files cannot be
converted and fail with a clear message.

Payments use Telegram's native Stars flow only: `sendInvoice` with
currency `XTR` and an empty provider token → `pre_checkout_query`
answered OK → `successful_payment` credits the pack. Crediting is
**idempotent per `telegram_payment_charge_id`** (stored in a UNIQUE
ledger column), so a re-delivered payment update can never credit twice.

## How Stars payouts work (for the operator)

- Telegram pays the developer **$0.013 per Star** received.
- Balance becomes withdrawable at **1,000 Stars (≈ $13)**; each payment
  is locked for **21 days** first.
- Withdrawal is in the bot's *Payments* section in Telegram / via
  **Fragment**, paid in **TON** — selling the TON on an exchange (own
  KYC) turns it into EUR. No company or bank account is needed to earn.

## Setup

Everything is built and the service is already installed and running in
"waiting for token" mode. One human step remains:

### Create the bot (4 steps, ~2 minutes, in Telegram)

1. Open **@BotFather** in Telegram and send `/newbot`.
2. Name it: **FilePress** (display name). Username: **`FilePressConvertBot`**
   (must end in `bot`; if taken, try `FilePressFilesBot` or similar and
   note the final username).
3. BotFather replies with a token that looks like
   `123456789:AA...` — copy it.
4. Paste it into `filepress.env` in this folder, after
   `TELEGRAM_BOT_TOKEN=` (nothing else to change, no restart needed —
   the running service picks it up within ~30 seconds).

Optional but recommended in BotFather: `/setdescription` and
`/setabouttext` — "Send me a file (image, PDF, video) and I'll convert
it: to PDF, JPG, MP3, merged, split, compressed. 3 free conversions a
day." and `/setuserpic` with a simple 📄 icon image.

### Run manually (for development)

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
TELEGRAM_BOT_TOKEN=... .venv/bin/python -m bot.main
```

### Service

`filepress-bot.service` (systemd, in this folder and in the venture's
`systemd-units/` backup) runs `bot.main` with restart-on-failure and
logs to `bot.log`. State (users, credits, payments ledger) lives in
`filepress.sqlite3` (SQLite). Back that file up to keep customer
balances.

## Tests

```bash
.venv/bin/python tests/test_store.py      # quota, daily reset, idempotent crediting
.venv/bin/python tests/test_convert.py    # every conversion on real fixture files
.venv/bin/python tests/test_payments.py   # invoice shape (XTR, empty token), flow
.venv/bin/python tests/dry_run.py         # full scripted conversation, mocked API
```

Current status: 65/65 tests pass (incl. tests/test_ebook.py — e-book
routing, the 30 ⭐ catalog entry, credit idempotency, failure-after-
payment credit restore, oversize rejection, owner exemption, and real
conversions of all six e-book formats; tests/test_upsell.py — the
limit-reached message carries one-tap buy buttons, premium actions are
labelled ⭐ Pro, /start shows prices; and tests/test_events_cleanup.py);
dry-run transcript is green end to end (start → photo → PDF → buy →
invoice → pre-checkout → payment → balance, with a duplicate payment
delivery correctly ignored).

Funnel events (conversion started/done/failed per action, limit
reached, invoice opened, payment success) are logged in the `events`
table; read them with `.venv/bin/python -m bot.stats [--days N]`.
Pending/merge/image-set files older than 24h are purged automatically
at startup and hourly, together with their disk files.

## Layout

```
bot/api.py      minimal Telegram Bot API client (stdlib only)
bot/app.py      update handling: commands, files, callbacks, payments
bot/convert.py  conversion functions (Pillow / pypdf / PyMuPDF / ffmpeg)
bot/ebook.py    e-book -> A5 PDF (EbookLib / WeasyPrint / Calibre)
bot/store.py    SQLite ledger: quota, packs, payments, sessions
bot/main.py     long-polling runner; waits for the token if unset
tests/          unit tests + dry-run harness + fixtures
```
