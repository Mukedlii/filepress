# BlockCraft: Frontier

Original procedural voxel-world Telegram Mini App. Frontend-only; no real-world cash or token balance. Serve this folder as a static site (the existing Vercel root can remain `blockcraft/`).

## Play / test

- `python -m http.server 8765 --directory blockcraft` from repository root
- Open http://localhost:8765 and press **Enter World**.
- `node blockcraft/logic.test.cjs` for the deterministic game logic checks.
- Debug hooks and screenshot staging are available only in the non-Telegram browser at `?debug=1`; add `&autoplay=1` or `&shot=shop` for QA.
- Production Telegram Mini App needs a real-device smoke test. Verify moving, mining, building, crafting, switching worlds, scrolling sheets, and payment cancellation; do not make test purchases with real Stars without authorization.

## What's new

- Four daily expeditions based on progress since first entry each UTC day, individually claimable. Seven-day capped daily-chest streak. Local coins buy fixed supply packs.
- Distinct Star-upgrade / coin-market tabs; skins, tools and companions previously owned can be equipped again without another purchase.
- Adaptive render scale, cached atlas icons, pooled particle assets, simulation paused behind sheets or when backgrounded.
- Compact mobile HUD with a direct expedition button. Multiplayer default is opt-in. The public relay uses random local IDs rather than Telegram names / IDs and rejects malformed messages. It is not a trusted backend; invite bonuses are now ordinary local supplies, not paid entitlements.
- Existing saves and world seed are retained; updated local/cloud save timing. Telegram CloudStorage is size limited, so large worlds remain local.

## Monetization: preserve present checkout; do not scale it yet

Existing fixed Telegram Stars invoice links and owner/demo behavior are unchanged. The frontend guards overlapping checkout and repeated callbacks, but the game still delivers on the WebApp callback and stores inventory on the client. This is **not a secure paid-entitlement ledger**. Do not treat a client callback, local or cloud save, Telegram unsafe init data, public MQTT claim, or screenshot as purchase proof.

Before scaling sales:
1. Add server endpoints to validate signed Telegram initData and create an invoice for a server-defined SKU/price in XTR.
2. Handle the bot's verified pre_checkout_query and successful_payment server-side, validate payload/currency/price/user, store the unique Telegram payment charge ID and grant entitlements idempotently in durable storage.
3. Reconcile purchases on login, support pending payments, refunds and /paysupport. Keep the bot token server-only. Configure webhook secret and monitor failures; preserve existing purchased items when migrating.
4. Test with Telegram test environment or a controlled authorized Stars purchase, including replay, refund, duplicate and interrupted checkout.
5. Measure activation (first mine/build step), next-day retention, shop opens, invoice completion and refunds with privacy-conscious aggregate metrics before adding new products. Prioritize permanent cosmetics and expansion packs; no pay-to-earn or cash-out.

Official payment docs: https://core.telegram.org/bots/payments-stars and https://core.telegram.org/bots/webapps

## Source layout

`index.html` markup and existing base styles; `turbo.css` visual overrides; `logic.js` testable procedural world/economy; `game.js` UI, rendering and game integration; `vendor/` unchanged original bundled Three.js and MQTT scripts. This split avoids editing a 1.2 MB monolithic HTML file.

## Secure Stars checkout (payment upgrade branch)

The new payment implementation intentionally has **no fallback to client-only
invoice delivery**. Do not merge this payment upgrade into production until
the environment and bot webhook have been prepared and verified; it will
display “Stars checkout is not yet available” and keep earned-coin purchases
and previous local entitlements working while unconfigured.

### Deployment checklist

The Vercel project root is `blockcraft/`; the Node HTTP function is
`api/payments.js`. Configure the following **server-only** environment
variables in the BlockCraft project, production only (not Crypto Miner or FilePress):

- `BLOCKCRAFT_BOT_TOKEN`: token for @BlockCraftGame_bot from BotFather (never commit to git or share publicly).
- `BLOCKCRAFT_REDIS_URL` and `BLOCKCRAFT_REDIS_TOKEN`: dedicated durable Upstash Redis HTTPS endpoint and write token. Confirm plan/billing limits; do not enable eviction for the payment ledger.
- `BLOCKCRAFT_WEBHOOK_SECRET`: a strong random secret consisting of Telegram-supported characters (A-Z, a-z, 0-9, underscore or hyphen); generate with `openssl rand -hex 32`.
- `BLOCKCRAFT_SUPPORT_CHAT_ID`: authorized operator's private Telegram chat ID, where the bot can deliver payment support.
- `BLOCKCRAFT_MINI_APP_URL`: verified production Mini App URL.
- `BLOCKCRAFT_PAYMENTS_ENABLED`: initially `0`; only change to `1` after webhook setup is verified and the new UI is deployed.

`GET /api/payments` reports configuration/enablement without revealing any
secrets. `POST /api/payments` accepts signed Telegram initData; invoice price
comes exclusively from the server catalog. After validating the bot identity
and checking it isn't running a different webhook or polling process, run
`node server/setup-webhook.cjs` with the server-only local env injected for a dry
run. Only the authorized operator should run `--activate --confirmed-no-other-handler`
after confirming no other handler will be disrupted; it validates support chat
and installs the webhook with the secret header and without dropping queued
updates. This is a separate operator action, not a public endpoint.
If an existing bot handler is present, integrate that handler instead of
overwriting it.

The payment service checks `getWebhookInfo` before creating an invoice. Payment
is recorded only from a secret-authenticated Telegram `successful_payment`
update. Lua atomically records unique charge IDs, user receipts, and permanent
entitlements, preventing repeat fulfillment. Pre-checkout validates the
server order, Telegram user, XTR currency and exact price and rejects cancelled
orders. Duplicate paid orders are recorded separately and sent for manual
refund/support review. Refunded-payment events update the receipt ledger.
The server records each receipt durably; after login or invoice close, the app
restores verified receipts for that authenticated account. When checkout is
disabled, verified previous receipts are still restored.

A saved local game still contains gameplay inventory and local legacy
entitlements (including old purchases/crafting); receipt synchronization adds
new benefits at most once per save. Local gameplay inventory remains editable
and device-local worlds are independent. Consumed refunded materials/coins
require manual support reconciliation. This is not a trusted multiplayer or
cash-convertible economy. There is deliberately no automatically paid test
transaction, no automatic refund, and no owner bypass for new live invoices.

Run `node --test blockcraft/server/payment.test.cjs` from repository root
for signed-data, catalog, HTTP, replay, cancellation, refund, and support
tests with a simulated Bot API and ledger. Also run `node blockcraft/logic.test.cjs`.
Before live launch, verify the actual Redis Lua transactions, webhook, and
a Telegram test-environment payment. A real paid purchase needs a separate
authorized user transaction; do not charge a customer to test the integration.

Official references: https://core.telegram.org/bots/payments-stars and
https://core.telegram.org/bots/webapps

## Player profile and outfits

Tap the multiplayer HUD or Inventory → Profile & wardrobe to choose a public nickname, skin tone and unlocked outfit. Other connected players receive the chosen nickname and appearance; Telegram account names and IDs are not sent to the public relay.

- Welcome chest: one free outfit, then another free discovery chest after every 100 mined blocks. The roll probability is Common 62%, Rare 30%, Epic 7%, Legendary 1%; if the selected tier is fully owned, the duplicate gives 50 non-purchasable-choice game coins. Free-chest access cannot be bought.
- Eight original voxel outfits, two in each rarity. Equipped Epic gives +10% mining speed; Legendary gives +15% mining speed and +10% ground movement. Only one equipped bonus applies.
- Fixed-content Stars outfit chests show exactly which outfit is supplied before purchase. The production frontend keeps these offers inactive until the verified Stars backend is enabled; no cash-out or item transfer. The optional paid Lucky chest is disabled by default.
- Profile and free chest history are saved locally and best-effort in a separate Telegram CloudStorage key. This is not a tamper-proof shared identity, presence, or account-level loot ledger; full server authority requires the payment/data integration.
- The odds are displayed before the free opening. No paid odds or artificial urgency.

### Optional discounted Lucky chest (disabled)
20 Stars for one random non-transferable outfit, disclosed 62/30/7/1 odds. Server uses cryptographic randomness after authenticated successful payment, persists the exact reward in the receipt, and enforces a seven-day approval cap atomically. Duplicate: 50 game coins; no real-world value or trading. Free chests remain available. **Do not set BLOCKCRAFT_PAID_RANDOM_ENABLED=1 until legal/consumer and age-compliance review is complete for the intended markets.** The server also requires a private BLOCKCRAFT_VERIFIED_ADULT_IDS list populated only through legitimate independent adult verification; Telegram initData is not proof of age. Without these, it is impossible to create or approve a paid random invoice. No real random payment was tested.

## Free GM and event rewards

The Events shop tab exposes redeemable free gifts and, only for a server-authenticated GM, self-grants and event code creation. Configure Production BLOCKCRAFT_BOT_TOKEN, BLOCKCRAFT_REDIS_URL, BLOCKCRAFT_REDIS_TOKEN, and BLOCKCRAFT_GM_IDS (comma-separated verified Telegram numeric IDs). The events API is independent of payment enablement, so free gifts work even when Stars payments remain disabled. No unsigned Telegram ID or local flag gives GM access.

The GM picks a fixed catalog reward or a server-drawn Lucky Outfit Gift, claim limit 1–1000, and expiry 1–30 days. An optional exact Telegram recipient ID restricts a one-person gift. A random shareable code is redeemable once per account, with an atomic campaign limit. Receipt history restores gifts without reissuing the same reward. Free event Lucky gifts use the same disclosed rarity distribution and are not purchases; no cash-out. Local gameplay inventory remains client-editable; this is not a trusted transferable economy.

### GM-assisted webhook setup
With checkout disabled, temporarily set BLOCKCRAFT_WEBHOOK_SETUP_ENABLED=1 in production. The signed GM Events panel can check the bot identity and current webhook. The operator must explicitly confirm that no other handler/polling process is active. It refuses another webhook, checks support delivery, installs the secret-authenticated endpoint without dropping pending updates, and verifies the result. Disable the setup flag after verification; activate checkout only after that and after verifying the new production deployment.

## Original soundtrack
Three original synthesized instrumental tracks (Neon Quarry, Iron Pulse, Skyline Drift) are bundled as MP3 files. Music starts on Enter World, respects visibility and local mute/volume preferences, and rotates through the playlist by default. Audio settings offer track selection, skip, music volume and separate effects control. No commercial recording, artist sample or copied melody is included. Reproduce the assets using tools/compose_music.py (Python, NumPy, SciPy, ffmpeg).
