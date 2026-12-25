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

Limits: max file size 20 MB (Telegram Bot API download limit), one
conversion at a time per user, temp files are always deleted.

## Pricing (Telegram Stars)

- **Free:** 3 conversions per user per day.
- **Day Pass — 50 ⭐:** unlimited conversions for 24 hours.
- **Power Pack — 300 ⭐:** 100 conversions, never expires.

Quota order: Day Pass → Power Pack credits → daily free slots. A failed
conversion never consumes quota (automatic refund).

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

The bot is **live** as [@FilePressConvert_bot](https://t.me/FilePressConvert_bot) — just open it and send a file. The notes below are for running your own instance.

### Create your own bot (4 steps, ~2 minutes, in Telegram)

1. Open **@BotFather** in Telegram and send `/newbot`.
2. Pick a display name and a username ending in `bot`.
3. BotFather replies with a token — copy it.
4. Paste it into `filepress.env` in this folder, after
`TELEGRAM_BOT_TOKEN=` (never commit the token); the running service picks
   it up within ~30 seconds).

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

Current status: 29/29 tests pass; dry-run transcript is green end to end
(start → photo → PDF → buy → invoice → pre-checkout → payment → balance,
with a duplicate payment delivery correctly ignored).

## Layout

```
bot/api.py      minimal Telegram Bot API client (stdlib only)
bot/app.py      update handling: commands, files, callbacks, payments
bot/convert.py  conversion functions (Pillow / pypdf / PyMuPDF / ffmpeg)
bot/store.py    SQLite ledger: quota, packs, payments, sessions
bot/main.py     long-polling runner; waits for the token if unset
tests/          unit tests + dry-run harness + fixtures
```
