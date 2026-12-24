// Pure planning helpers: page-range parsing, format tables, dimension math.
// UMD: window.FPWPlan / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FPWPlan = api;
})(typeof self !== 'undefined' ? self : this, function () {

  // Parse "1-3,5,8" into sorted unique 1-based page numbers within totalPages.
  function parsePageRanges(input, totalPages) {
    if (!input || !String(input).trim()) throw new Error('Empty page range');
    if (!Number.isInteger(totalPages) || totalPages < 1) throw new Error('Invalid page count');
    const pages = new Set();
    const parts = String(input).split(',');
    for (const partRaw of parts) {
      const part = partRaw.trim();
      if (!part) throw new Error('Invalid page range: empty segment');
      const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) throw new Error('Invalid page range: "' + part + '"');
      const start = parseInt(m[1], 10);
      const end = m[2] !== undefined ? parseInt(m[2], 10) : start;
      if (start < 1 || end < start) throw new Error('Invalid page range: "' + part + '"');
      if (end > totalPages) throw new Error('Page ' + end + ' is beyond the document (' + totalPages + ' pages)');
      for (let p = start; p <= end; p++) pages.add(p);
    }
    return Array.from(pages).sort((a, b) => a - b);
  }

  const IMAGE_FORMATS = {
    jpg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' },
    png: { mime: 'image/png', ext: 'png', label: 'PNG' },
    webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' },
  };

  function formatInfo(format) {
    const f = IMAGE_FORMATS[String(format || '').toLowerCase()];
    if (!f) throw new Error('Unsupported format: ' + format);
    return f;
  }

  // Fit (w,h) inside (maxW,maxH); never upscale. Null limits are ignored.
  function fitDimensions(w, h, maxW, maxH) {
    if (!(w > 0 && h > 0)) throw new Error('Invalid dimensions');
    let scale = 1;
    if (maxW && w > maxW) scale = Math.min(scale, maxW / w);
    if (maxH && h > maxH) scale = Math.min(scale, maxH / h);
    return {
      width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale)),
      scale,
    };
  }

  function clampQuality(q) {
    const n = Number(q);
    if (!Number.isFinite(n)) return 0.85;
    return Math.min(1, Math.max(0.05, n));
  }

  function baseName(fileName) {
    const name = String(fileName || 'file');
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(0, dot) : name;
  }

  return { parsePageRanges, IMAGE_FORMATS, formatInfo, fitDimensions, clampQuality, baseName };
});
