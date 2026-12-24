// Real-browser smoke test (headless Chromium via playwright-core).
// Serves the app folder, loads the page, and exercises the actual conversion
// code paths in the page context: quota badge, image convert, images->PDF,
// PDF merge/split via the vendored pdf-lib, PDF->images via vendored pdf.js,
// and the unlock modal. Run: node tests/browser-smoke.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    const data = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, r));
const base = 'http://127.0.0.1:' + server.address().port + '/';

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(base, { waitUntil: 'load' });
const title = await page.title();
console.log('title:', title);

// Quota badge should show 3 free left on a fresh profile.
const badge = await page.textContent('#quotaBadge');
console.log('quota badge:', badge.trim());

const results = await page.evaluate(async () => {
  const out = {};
  // 1) Image conversion: build a PNG in a canvas, convert to JPG via FPWImages.
  const c = document.createElement('canvas'); c.width = 40; c.height = 20;
  const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 40, 20);
  const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([pngBlob], 'test.png', { type: 'image/png' });
  const jpg = await window.FPWImages.convertImage(file, { format: 'jpg', quality: 0.8 });
  out.imageConvert = { type: jpg.type, size: jpg.size };

  // 2) Images -> PDF via FPWPDF.
  const embeddable = await window.FPWImages.imageFileToEmbeddable(file);
  const pdfBytes = await window.FPWPDF.imagesToPdf([embeddable, embeddable]);
  out.imagesToPdfPages = await window.FPWPDF.pageCount(pdfBytes);

  // 3) Merge + split via vendored pdf-lib.
  const merged = await window.FPWPDF.mergePdfs([pdfBytes, pdfBytes]);
  out.mergedPages = await window.FPWPDF.pageCount(merged);
  const one = await window.FPWPDF.extractPages(merged, [2]);
  out.extractedPages = await window.FPWPDF.pageCount(one);

  // 4) PDF -> images via vendored pdf.js.
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  const doc = await window.pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
  out.pdfJsPages = doc.numPages;
  const p1 = await doc.getPage(1);
  const vp = p1.getViewport({ scale: 1 });
  out.pdfJsViewport = { w: Math.round(vp.width), h: Math.round(vp.height) };

  // 5) Quota logic in-page.
  out.quotaBefore = window.FPWQuota.remaining(localStorage, window.FPW_CONFIG.freePerDay);
  window.FPWQuota.recordConversion(localStorage);
  out.quotaAfter = window.FPWQuota.remaining(localStorage, window.FPW_CONFIG.freePerDay);
  return out;
});
console.log('in-page results:', JSON.stringify(results));

// Unlock modal opens and shows the Gumroad buy link.
await page.click('#unlockBtn');
const buyHref = await page.getAttribute('#buyLink', 'href');
console.log('buy link:', buyHref);
const modalVisible = await page.isVisible('#unlockModal');
console.log('unlock modal visible:', modalVisible);

await browser.close();
server.close();

const failures = [];
if (!title.includes('FilePress Web')) failures.push('title');
if (!badge.includes('3 free')) failures.push('badge: ' + badge);
if (results.imageConvert.type !== 'image/jpeg' || results.imageConvert.size < 100) failures.push('imageConvert');
if (results.imagesToPdfPages !== 2) failures.push('imagesToPdfPages');
if (results.mergedPages !== 4) failures.push('mergedPages');
if (results.extractedPages !== 1) failures.push('extractedPages');
if (results.pdfJsPages !== 2) failures.push('pdfJsPages');
if (results.quotaBefore !== 3 || results.quotaAfter !== 2) failures.push('quota logic');
if (!buyHref || !buyHref.includes('gumroad.com/l/eftqe')) failures.push('buy link');
if (!modalVisible) failures.push('modal');
const realErrors = errors.filter((e) => !e.includes('favicon'));
if (realErrors.length) failures.push('page errors: ' + realErrors.join(' | '));

if (failures.length) { console.error('SMOKE FAIL:', failures.join('; ')); process.exit(1); }
console.log('SMOKE OK — all in-browser conversion paths work');
