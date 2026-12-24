// Browser-only image operations using Canvas. Everything happens locally:
// the image is decoded in the tab, re-encoded, and offered as a download.
(function () {
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image: ' + file.name)); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Encoding failed'));
      }, mime, quality);
    });
  }

  // Convert / compress / resize one image file. opts: {format, quality, maxWidth, maxHeight}
  async function convertImage(file, opts) {
    const plan = window.FPWPlan;
    const info = plan.formatInfo(opts.format);
    const { img, url } = await loadImageFromFile(file);
    try {
      const dims = plan.fitDimensions(img.naturalWidth, img.naturalHeight, opts.maxWidth || null, opts.maxHeight || null);
      const canvas = document.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d');
      if (info.mime === 'image/jpeg') { // avoid black background from transparency
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, dims.width, dims.height);
      const quality = info.mime === 'image/png' ? undefined : plan.clampQuality(opts.quality);
      return await canvasToBlob(canvas, info.mime, quality);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Decode an image file to PNG or JPEG bytes (for embedding into a PDF).
  async function imageFileToEmbeddable(file) {
    const { img, url } = await loadImageFromFile(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      // JPEG has no alpha; PNG keeps it. Default to JPEG bytes unless the
      // source has transparency worth keeping (png/webp inputs).
      const wantPng = file.type === 'image/png' || file.type === 'image/webp';
      const blob = await canvasToBlob(canvas, wantPng ? 'image/png' : 'image/jpeg', 0.92);
      const buf = await blob.arrayBuffer();
      return { bytes: new Uint8Array(buf), type: wantPng ? 'png' : 'jpg' };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  window.FPWImages = { convertImage, imageFileToEmbeddable, loadImageFromFile, canvasToBlob };
})();
