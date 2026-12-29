# FilePress Web — Gumroad → Dodo Payments go-live checklist

State (2026-12-29): the app code is provider-switchable. `config.js` is the
single switch (`payment.provider` + the provider blocks). Production still
runs Gumroad; the Dodo wiring lives on the `filepress-web-dodo` branch
(Vercel preview) with `provider: 'dodo'`, TEST mode, and an empty
`checkoutUrl`/`productId`. License validation uses Dodo's PUBLIC endpoints
(`POST /licenses/activate`, `POST /licenses/validate` on
`test.dodopayments.com` / `live.dodopayments.com`) — no API key ships in the
app. Gumroad sales to date: 0, so no existing key holders are stranded by the
switch.

## Phase A — finish TEST-mode validation (needs one signed-in Dodo session)

Blocked on 2026-12-29: no Dodo test API key is stored anywhere in the
workspace, and the dashboard needs a human sign-in. In one sitting (Mark
present for the sign-in):

1. Sign in at app.dodopayments.com (test mode), account
   mukedlii.project@gmail.com.
2. Create a License Key entitlement: automatic fulfillment, **No
   expiration**, activations limit **3**, activation message pointing to the
   FilePress Web unlock modal.
3. Create the TEST product **"FilePress Web — Lifetime"**, $19 one-time,
   attach the entitlement.
4. Put the test product id + test checkout URL
   (`https://test.checkout.dodopayments.com/buy/<productId>`) into
   `config.js` on the preview branch, redeploy the preview.
5. Buy the test product with a Dodo test card, take the emailed key, and run
   the real end-to-end pass: checkout → key → unlock modal → unlock persists
   (`node tests/preview-dodo-smoke.mjs <preview-url>` covers the app side;
   this step adds the one leg that needs a real key).
6. (Optional) create a test API key (`dodo_test_...`, Developer → API Keys)
   and store it in the venture credential store so future product setup does
   not need the dashboard.

## Phase B — Mark's two steps (only he can do these)

At app.dodopayments.com/verification, in live mode:

1. **Persona identity verification** — government photo ID + selfie.
2. **Bank details** — his Wise HU IBAN for payouts.

Nothing goes live before both are approved. No identity step is needed for
Phase A or for any of the code work.

## Phase C — go-live (Szotyi, after Phase B approval; config + deploy only)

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
