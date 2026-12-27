'use strict';
/* Tiny dependency-free PDF writer for the MarkCheck report.
   Produces a simple, valid multi-page PDF (Helvetica, wrapped text). */
(function (global) {
function esc(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7e]/g, function (c) { return c === '—' ? '-' : '?'; });
}
function wrap(text, max) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
/* items: [{t:'h'|'p'|'li', text}] -> PDF bytes (Uint8Array) */
function makePdf(title, items) {
  const pages = [];
  let page = [];
  let y = 742;
  function newPage() { pages.push(page); page = []; y = 742; }
  function put(size, font, text, dy) {
    y -= dy;
    if (y < 60) newPage();
    page.push('BT /' + font + ' ' + size + ' Tf 56 ' + y + ' Td (' + esc(text) + ') Tj ET');
  }
  put(20, 'F2', title, 0);
  for (const it of items) {
    if (it.t === 'h') { put(13, 'F2', '', 10); for (const ln of wrap(it.text, 62)) put(13, 'F2', ln, 17); }
    else if (it.t === 'li') { const ls = wrap(it.text, 66); ls.forEach((ln, i) => put(10.5, 'F1', (i === 0 ? '- ' : '  ') + ln, 14)); }
    else { for (const ln of wrap(it.text, 70)) put(10.5, 'F1', ln, 14); }
    put(1, 'F1', '', 4);
  }
  pages.push(page);
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = pages.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
  objects[2] = '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  pages.forEach(function (content, i) {
    const pageObj = 5 + i * 2, contentObj = 6 + i * 2;
    const stream = content.join('\n');
    objects[pageObj] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + contentObj + ' 0 R >>';
    objects[contentObj] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
  });
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    if (!objects[i]) continue;
    offsets[i] = out.length;
    out += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const xrefPos = out.length;
  const n = objects.length;
  out += 'xref\n0 ' + n + '\n0000000000 65535 f \n';
  for (let i = 1; i < n; i++) out += String(offsets[i] || 0).padStart(10, '0') + ' 00000 n \n';
  out += 'trailer\n<< /Size ' + n + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';
  return new TextEncoder().encode(out);
}
const api = { makePdf };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
global.MarkPdf = api;
})(typeof window !== 'undefined' ? window : globalThis);
