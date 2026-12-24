// PDF operations built on pdf-lib. Works in the browser (window.PDFLib from the
// vendored UMD build) and in Node tests (require('pdf-lib')).
// UMD: window.FPWPDF / module.exports (factory takes the PDFLib implementation).
(function (root, factory) {
  let lib = null;
  if (typeof module !== 'undefined' && module.exports) {
    try { lib = require('pdf-lib'); } catch (e) { lib = null; }
    module.exports = factory(lib);
  } else {
    root.FPWPDF = factory(root.PDFLib);
  }
})(typeof self !== 'undefined' ? self : this, function (PDFLib) {
  if (!PDFLib) throw new Error('pdf-lib is not loaded');
  const { PDFDocument } = PDFLib;

  async function loadPdf(bytes) {
    return PDFDocument.load(bytes, { ignoreEncryption: true });
  }

  async function pageCount(bytes) {
    const doc = await loadPdf(bytes);
    return doc.getPageCount();
  }

  // Merge several PDFs (array of Uint8Array/ArrayBuffer) into one PDF (Uint8Array).
  async function mergePdfs(listOfBytes) {
    if (!Array.isArray(listOfBytes) || listOfBytes.length === 0) {
      throw new Error('No PDFs to merge');
    }
    const out = await PDFDocument.create();
    for (const bytes of listOfBytes) {
      const src = await loadPdf(bytes);
      const pages = await out.copyPages(src, src.getPageIndices());
      for (const p of pages) out.addPage(p);
    }
    return out.save();
  }

  // Extract the given 1-based pages into a new PDF (Uint8Array).
  async function extractPages(bytes, oneBasedPages) {
    if (!Array.isArray(oneBasedPages) || oneBasedPages.length === 0) {
      throw new Error('No pages selected');
    }
    const src = await loadPdf(bytes);
    const total = src.getPageCount();
    const out = await PDFDocument.create();
    const indices = oneBasedPages.map((p) => {
      if (p < 1 || p > total) throw new Error('Page ' + p + ' out of range');
      return p - 1;
    });
    const pages = await out.copyPages(src, indices);
    for (const p of pages) out.addPage(p);
    return out.save();
  }

  // Build one PDF from image byte arrays. Each item: {bytes, type: 'png'|'jpg'}.
  // Each image gets its own page sized to the image (at 96 dpi -> points scale 0.75).
  async function imagesToPdf(images) {
    if (!Array.isArray(images) || images.length === 0) {
      throw new Error('No images given');
    }
    const doc = await PDFDocument.create();
    for (const img of images) {
      let embedded;
      if (img.type === 'png') embedded = await doc.embedPng(img.bytes);
      else if (img.type === 'jpg' || img.type === 'jpeg') embedded = await doc.embedJpg(img.bytes);
      else throw new Error('Unsupported image type for PDF: ' + img.type);
      const scale = 0.75; // px -> pt so pages match on-screen size roughly
      const page = doc.addPage([embedded.width * scale, embedded.height * scale]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width * scale, height: embedded.height * scale });
    }
    return doc.save();
  }

  return { pageCount, mergePdfs, extractPages, imagesToPdf };
});
