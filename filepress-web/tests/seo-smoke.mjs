// SEO pages smoke test (headless Chromium via playwright-core).
// Serves the app folder, loads sample generated SEO pages, checks titles,
// H1s, converter presets, and runs REAL conversions through the UI on three
// pages (png-to-jpg, merge-pdf, pdf-to-png). Also validates sitemap/robots.
// Run: node tests/seo-smoke.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const data = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, r));
const base = 'http://127.0.0.1:' + server.address().port + '/';

// ---- sitemap / robots validation (no browser needed) ----------------------
const sitemap = await readFile(join(ROOT, 'sitemap.xml'), 'utf8');
const robots = await readFile(join(ROOT, 'robots.txt'), 'utf8');
const urlCount = (sitemap.match(/<url>/g) || []).length;
console.log('sitemap URLs:', urlCount);

// Build two tiny PDFs in Node for the merge / pdf-to-image tests.
async function makePdf(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return Buffer.from(await doc.save());
}
const pdfA = await makePdf(2);
const pdfB = await makePdf(3);

const browser = await chromium.launch({ executablePath: EXE });
const failures = [];
const errors = [];

async function newTrackedPage() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return page;
}

// ---- 1) png-to-jpg: preset + real UI conversion ---------------------------
{
  const page = await newTrackedPage();
  await page.goto(base + 'png-to-jpg/', { waitUntil: 'load' });
  const title = await page.title();
  const h1 = await page.textContent('h1');
  const fmt = await page.inputValue('#imgFormat');
  const panelVisible = await page.isVisible('#tool-image');
  const badge = (await page.textContent('#quotaBadge')).trim();
  console.log('png-to-jpg:', { title, h1: h1.trim(), fmt, panelVisible, badge });
  if (!title.includes('PNG to JPG')) failures.push('png-to-jpg title');
  if (!h1.includes('PNG to JPG')) failures.push('png-to-jpg h1');
  if (fmt !== 'jpg') failures.push('png-to-jpg preset format: ' + fmt);
  if (!panelVisible) failures.push('png-to-jpg image panel not visible');
  if (!badge.includes('3 free')) failures.push('png-to-jpg badge: ' + badge);

  // Create a PNG in-page, feed it through the real file input, click Convert.
  const pngB64 = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 30; c.height = 30;
    c.getContext('2d').fillStyle = '#00f'; c.getContext('2d').fillRect(0, 0, 30, 30);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dataUrl = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
    return dataUrl.split(',')[1];
  });
  await page.setInputFiles('[data-file="image"]', {
    name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(pngB64, 'base64'),
  });
  await page.click('[data-run="image"]');
  await page.waitForSelector('#resultList li a', { timeout: 10000 });
  const resultName = await page.textContent('#resultList li a');
  console.log('png-to-jpg conversion result:', resultName.trim());
  if (!resultName.includes('.jpg')) failures.push('png-to-jpg result not a .jpg: ' + resultName);
  await page.close();
}

// ---- 2) merge-pdf: preset + real UI merge ---------------------------------
{
  const page = await newTrackedPage();
  await page.goto(base + 'merge-pdf/', { waitUntil: 'load' });
  const title = await page.title();
  const panelVisible = await page.isVisible('#tool-merge');
  console.log('merge-pdf:', { title, panelVisible });
  if (!title.includes('Merge PDF')) failures.push('merge-pdf title');
  if (!panelVisible) failures.push('merge-pdf panel not visible (preset failed)');
  await page.setInputFiles('[data-file="merge"]', [
    { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdfA },
    { name: 'b.pdf', mimeType: 'application/pdf', buffer: pdfB },
  ]);
  await page.click('[data-run="merge"]');
  await page.waitForSelector('#resultList li a', { timeout: 10000 });
  const resultName = await page.textContent('#resultList li a');
  console.log('merge-pdf conversion result:', resultName.trim());
  if (!resultName.includes('.pdf')) failures.push('merge-pdf result: ' + resultName);
  await page.close();
}

// ---- 3) pdf-to-png: preset + real UI render --------------------------------
{
  const page = await newTrackedPage();
  await page.goto(base + 'pdf-to-png/', { waitUntil: 'load' });
  const title = await page.title();
  const fmt = await page.inputValue('#pdf2imgFormat');
  const panelVisible = await page.isVisible('#tool-pdf2img');
  console.log('pdf-to-png:', { title, fmt, panelVisible });
  if (!title.includes('PDF to PNG')) failures.push('pdf-to-png title');
  if (fmt !== 'png') failures.push('pdf-to-png preset format: ' + fmt);
  if (!panelVisible) failures.push('pdf-to-png panel not visible (preset failed)');
  await page.setInputFiles('[data-file="pdf2img"]', {
    name: 'doc.pdf', mimeType: 'application/pdf', buffer: pdfA,
  });
  await page.click('[data-run="pdf2img"]');
  await page.waitForSelector('#resultList li a', { timeout: 15000 });
  const resultName = await page.textContent('#resultList li a');
  console.log('pdf-to-png conversion result:', resultName.trim());
  if (!resultName.includes('.png')) failures.push('pdf-to-png result: ' + resultName);
  await page.close();
}

// ---- 4) hub page ------------------------------------------------------------
{
  const page = await newTrackedPage();
  await page.goto(base + 'tools/', { waitUntil: 'load' });
  const title = await page.title();
  const links = await page.$$eval('a[href^="../"]', (as) => as.map((a) => a.getAttribute('href')));
  console.log('tools hub:', { title, toolLinks: links.length });
  if (!title.includes('All Tools')) failures.push('hub title');
  if (links.length < 46) failures.push('hub links: ' + links.length);
  await page.close();
}

await browser.close();
server.close();

if (urlCount !== 48) failures.push('sitemap url count: ' + urlCount);
if (!robots.includes('Sitemap: https://filepress-filepress-web.vercel.app/sitemap.xml')) failures.push('robots sitemap line');
const realErrors = errors.filter((e) => !e.includes('favicon'));
if (realErrors.length) failures.push('page errors: ' + realErrors.join(' | '));

if (failures.length) { console.error('SEO SMOKE FAIL:', failures.join('; ')); process.exit(1); }
console.log('SEO SMOKE OK — sample pages render, presets apply, real conversions work');
