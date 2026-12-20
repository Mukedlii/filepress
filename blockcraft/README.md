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

## Player profile and outfits

Tap the multiplayer HUD or Inventory → Profile & wardrobe to choose a public nickname, skin tone and unlocked outfit. Other connected players receive the chosen nickname and appearance; Telegram account names and IDs are not sent to the public relay.

- Welcome chest: one free outfit, then another free discovery chest after every 100 mined blocks. The roll probability is Common 62%, Rare 30%, Epic 7%, Legendary 1%; if the selected tier is fully owned, the duplicate gives 50 non-purchasable-choice game coins. Free-chest access cannot be bought.
- Eight original voxel outfits, two in each rarity. Equipped Epic gives +10% mining speed; Legendary gives +15% mining speed and +10% ground movement. Only one equipped bonus applies.
- Fixed-content Stars outfit chests show exactly which outfit is supplied before purchase. The production frontend keeps these offers inactive until the verified Stars backend is enabled; no cash-out or item transfer. The 20 Stars Lucky chest is displayed as unavailable; optional paid random purchases are separately gated in the secure payment branch pending age and market review.
- Profile and free chest history are saved locally and best-effort in a separate Telegram CloudStorage key. This is not a tamper-proof shared identity, presence, or account-level loot ledger; full server authority requires the payment/data integration.
- The odds are displayed before the free opening. No paid odds or artificial urgency.
