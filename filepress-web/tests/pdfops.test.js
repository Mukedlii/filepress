const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const pdfops = require('../lib/pdfops.js');

// 1x1 transparent PNG
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

async function makePdf(pages) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return doc.save();
}

test('mergePdfs concatenates page counts', async () => {
  const a = await makePdf(2);
  const b = await makePdf(3);
  const merged = await pdfops.mergePdfs([a, b]);
  assert.equal(await pdfops.pageCount(merged), 5);
});

test('mergePdfs rejects an empty list', async () => {
  await assert.rejects(() => pdfops.mergePdfs([]));
});

test('extractPages keeps exactly the selected pages', async () => {
  const src = await makePdf(6);
  const out = await pdfops.extractPages(src, [1, 3, 4]);
  assert.equal(await pdfops.pageCount(out), 3);
});

test('extractPages rejects out-of-range pages', async () => {
  const src = await makePdf(2);
  await assert.rejects(() => pdfops.extractPages(src, [3]));
});

test('imagesToPdf creates one page per image', async () => {
  const pdf = await pdfops.imagesToPdf([
    { bytes: PNG_1PX, type: 'png' },
    { bytes: PNG_1PX, type: 'png' },
  ]);
  assert.equal(await pdfops.pageCount(pdf), 2);
});

test('imagesToPdf rejects unsupported types', async () => {
  await assert.rejects(() => pdfops.imagesToPdf([{ bytes: PNG_1PX, type: 'gif' }]));
});
