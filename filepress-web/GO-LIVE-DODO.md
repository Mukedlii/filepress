# FilePress Web — Gumroad → Dodo Payments go-live checklist

State (2026-12-29): the app code is provider-switchable. `config.js` is the
single switch (`payment.provider` + the provider blocks). Production still
runs Gumroad; the Dodo wiring lives on the `filepress-web-dodo` branch
(Vercel preview) with `provider: 'dodo'`, TEST mode, and the TEST product id
+ checkout URL wired in. License validation uses Dodo's PUBLIC endpoints
(`POST /licenses/activate`, `POST /licenses/validate` on
`test.dodopayments.com` / `live.dodopayments.com`) — no API key ships in the
app. Gumroad sales to date: 0, so no existing key holders are stranded by the
switch.

## Phase A — TEST-mode validation — DONE (2026-12-29)

Completed evidence:

1. Dodo TEST License Key entitlement created and active:
   `ent_0Nv6LNW1xIL7oFdLaeXYp` — automatic fulfillment, **no expiration**,
   activations limit **3**.
2. Dodo TEST product created: **"FilePress Web — Lifetime"**, $19 one-time,
   `pdt_0Nv6LWb0wyNHtvSLF43DH`, with the entitlement attached.
3. A real TEST purchase completed with a Dodo test card:
   payment `pay_0Nv6Ls4HvMwT81ttIz8D7`. Dodo issued a real TEST license key
   by email (the key itself is not recorded in this repo).
4. `config.js` on `filepress-web-dodo` now holds the TEST product id and
   checkout URL
   (`https://test.checkout.dodopayments.com/buy/pdt_0Nv6LWb0wyNHtvSLF43DH?quantity=1`);
   config commit `7a266280472745bd2c99c0bc2cb0fe560a044581`.
5. The emailed real TEST key was run through the app's own
   `lib/license.js` Dodo path in Node against the TEST API:
   - bogus key: `POST /licenses/activate` → **404** `NOT_FOUND`; app result
     `{ ok: false, reason: 'not_found' }`.
   - real key: `POST /licenses/activate` → **201**, license
     `lic_0Nv6M2AFxfqri2fWDriyU`, instance
     `lki_0Nv7cMCJsC79Uvt5Nq0IM`; app result `{ ok: true, reason: 'valid' }`.
   - instance validation: `POST /licenses/validate` → **200**
     `{ valid: true }`; app result `{ ok: true, reason: 'valid' }`.
6. Suites: `npm test` **34/34 passed**. Local
   `node tests/preview-dodo-smoke.mjs` passed with the wired config: Dodo
   TEST buy button visible with the exact checkout URL, free quota drained
   3 → 0, bogus key rejected, and the modal unlock persisted across reload.
   Note: the sandbox Chromium cannot reach the Dodo API directly
   (`network error`), so the smoke's browser-side key calls used intercepted
   documented responses; the real-key API proof above was done through the
   same `lib/license.js` code in Node, where the TEST API is reachable.
7. Optional test API key: not created; the public license endpoints were
   sufficient for Phase A, and no secret was added to the app or repo.

## Phase B — Mark's two steps (only he can do these) — OPEN

Status (2026-12-29): Mark's verification work is in progress on his side;
live activation still waits for Dodo approval of both steps below.

At app.dodopayments.com/verification, in live mode:

1. **Persona identity verification** — government photo ID + selfie.
2. **Bank details** — his Wise HU IBAN for payouts.

Nothing goes live before both are approved. No identity step is needed for
Phase A or for any of the code work.

## Phase C — go-live (Szotyi, after Phase B approval; config + deploy only) — OPEN

1. In Dodo LIVE mode create the product fresh (test products do not carry
   over): **"FilePress Web — Lifetime"**, $19 one-time, with a live License
   Key entitlement (automatic fulfillment, no expiration, activations
   limit 3).
2. In `config.js` set the `dodo` block to live values: `mode: 'live'`,
   `apiBase: 'https://live.dodopayments.com'`, the live `productId` and
   `checkoutUrl` (`https://checkout.dodopayments.com/buy/<productId>`).
   `provider` stays `'dodo'`.
3. In `tools/generate-seo.mjs` set `BUY` to the live Dodo checkout URL and
   regenerate the SEO pages (`node tools/generate-seo.mjs`), so the static
   buy anchors match config.js again.
4. Run the suites: `npm test` and
   `node tests/preview-dodo-smoke.mjs` (local), then merge the
   `filepress-web-dodo` branch to `main` → production deploy.
5. Verify on production: the unlock modal's buy button opens the Dodo live
   checkout; a bogus key is rejected with "(not found)"; the free quota
   still shows 3/day. First real purchase check: one genuine $19 purchase,
   confirm the key arrives by email and unlocks; refund it afterwards if it
   was only a test.
6. Leave the Gumroad product published but unlinked for ~30 days as a
   fallback, then unpublish it. (0 sales / 0 keys exist, so nothing else is
   owed to it.)
7. Update `README.md` and the venture notes: provider = Dodo (live),
   Gumroad retired for FilePress Web.

## Notes

- Fee figures conflict in Dodo's own sources (pricing page 4% + $0.40,
  +1.5% international, vs Terms 5% + $0.50) — judge by the first real
  transaction, not the brochure.
- A refunded Dodo purchase disables its key server-side; the app checks
  keys at entry time (same behaviour as the old Gumroad flow), it does not
  re-validate stored unlocks on every load.
