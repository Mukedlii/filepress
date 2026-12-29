# FilePress Web

A 100% client-side file-converter PWA. Every conversion runs in the browser —
files never leave the user's device — and the app works offline after the
first visit (service worker caches the app shell and the vendored PDF libs).

## Features
- Images: JPG/PNG/WebP conversion, quality/compression control, resize (max W/H)
- Multiple images → one PDF
- PDF: merge, split/extract pages (page ranges like `1-3,5,8`), PDF pages → images
- Free tier: 3 conversions per day (local counter)
- Unlock: one-time $19 purchase ("FilePress Web — Lifetime"); the license
  key is verified in-app against the active payment provider (see
  `config.js` — the single provider switch). Gumroad (legacy, production
  until the switch): `POST https://api.gumroad.com/v2/licenses/verify`.
  Dodo Payments (prepared, TEST mode): the public
  `POST /licenses/activate` + `/licenses/validate` endpoints — see
  `GO-LIVE-DODO.md` for the go-live checklist

## SEO pages
- `tools/generate-seo.mjs` + `tools/seo-pages.mjs` generate 46 static landing
  pages (one per supported conversion, e.g. `/png-to-jpg/`, `/merge-pdf/`),
  each embedding the working converter pre-set for that task, plus a
  `/tools/` hub, `sitemap.xml` and `robots.txt`. Re-run the generator after
  editing `index.html` or the page data; generated pages are committed.
- Google Search Console: verify the domain property for
  filepress-filepress-web.vercel.app and submit `sitemap.xml` (needs the
  owner's Google login — not done automatically).

## Layout
- `index.html`, `styles.css`, `app.js` — UI
- `config.js` — payment provider switch (Gumroad/Dodo) + buy URL + free quota
- `lib/` — quota, license, planning helpers (UMD, unit-tested), pdf-lib ops, canvas image ops
- `vendor/` — pdf-lib 1.17.1 + pdf.js 3.11.174, vendored for offline use
- `sw.js`, `manifest.webmanifest`, `icons/` — PWA shell

## Tests
- `npm test` — Node unit tests (quota, license flow with mocked fetch, page-range
  parsing, pdf-lib merge/split/images→PDF)
- `node tests/browser-smoke.mjs` — real headless-Chromium pass over every
  conversion path in the page context (needs playwright-core + a Chromium build)

## Notes
- Gumroad (legacy provider): sales 0 to date, payouts paused until the
  account holder submits an identity document. The Dodo switch is prepared
  on the `filepress-web-dodo` branch; production stays on Gumroad until
  Dodo live activation — see `GO-LIVE-DODO.md`.
