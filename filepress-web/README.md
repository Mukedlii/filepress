# FilePress Web

A 100% client-side file-converter PWA. Every conversion runs in the browser —
files never leave the user's device — and the app works offline after the
first visit (service worker caches the app shell and the vendored PDF libs).

## Features
- Images: JPG/PNG/WebP conversion, quality/compression control, resize (max W/H)
- Multiple images → one PDF
- PDF: merge, split/extract pages (page ranges like `1-3,5,8`), PDF pages → images
- Free tier: 3 conversions per day (local counter)
- Unlock: one-time $19 Gumroad purchase ("FilePress Web — Lifetime"),
  license key verified in-app against Gumroad's license API
  (`POST https://api.gumroad.com/v2/licenses/verify`, `increment_uses_count=false`)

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
- `config.js` — Gumroad product permalink/id + buy URL + free quota
- `lib/` — quota, license, planning helpers (UMD, unit-tested), pdf-lib ops, canvas image ops
- `vendor/` — pdf-lib 1.17.1 + pdf.js 3.11.174, vendored for offline use
- `sw.js`, `manifest.webmanifest`, `icons/` — PWA shell

## Tests
- `npm test` — Node unit tests (quota, license flow with mocked fetch, page-range
  parsing, pdf-lib merge/split/images→PDF)
- `node tests/browser-smoke.mjs` — real headless-Chromium pass over every
  conversion path in the page context (needs playwright-core + a Chromium build)

## Notes
- The Gumroad product starts as a DRAFT; license keys exist only after it is
  published and sold. Gumroad payouts are currently paused until the account
  holder submits an identity document — sales can still come in meanwhile.
