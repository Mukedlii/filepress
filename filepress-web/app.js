// FilePress Web — UI wiring. All conversion work is local (see lib/).
(function () {
  const cfg = window.FPW_CONFIG;
  const quota = window.FPWQuota;
  const license = window.FPWLicense;
  const plan = window.FPWPlan;

  const state = {
    files: { image: [], img2pdf: [], merge: [], split: [], pdf2img: [] },
  };

  const $ = (sel) => document.querySelector(sel);
  const statusEl = $('#status');

  function setStatus(msg, isError) {
    statusEl.textContent = msg || '';
    statusEl.className = 'status' + (isError ? ' error' : '');
  }

  function unlocked() { return license.isUnlocked(localStorage); }

  function refreshQuotaBadge() {
    const badge = $('#quotaBadge');
    if (unlocked()) {
      badge.textContent = '♾️ Lifetime unlocked';
      $('#unlockBtn').textContent = '♾️ Unlocked';
      $('#unlockBtn').disabled = true;
    } else {
      const left = quota.remaining(localStorage, cfg.freePerDay);
      badge.textContent = left + ' free left today';
    }
  }

  // ---- quota gate -------------------------------------------------------
  function gate() {
    if (quota.canConvert(localStorage, cfg.freePerDay, unlocked())) return true;
    openUnlock("You've used today's " + cfg.freePerDay + ' free conversions.');
    return false;
  }
  function afterConversion() {
    if (!unlocked()) quota.recordConversion(localStorage);
    refreshQuotaBadge();
  }

  // ---- downloads --------------------------------------------------------
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.textContent = '⬇️ ' + filename;
    li.appendChild(link);
    $('#resultList').appendChild(li);
    $('#results').classList.remove('hidden');
  }

  // ---- file lists -------------------------------------------------------
  function renderList(tool) {
    const ul = $('#list-' + tool);
    ul.innerHTML = '';
    state.files[tool].forEach((f, i) => {
      const li = document.createElement('li');
      li.textContent = f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB) ';
      const rm = document.createElement('button');
      rm.textContent = '✕'; rm.className = 'rm';
      rm.onclick = () => { state.files[tool].splice(i, 1); renderList(tool); };
      li.appendChild(rm);
      ul.appendChild(li);
    });
    if (tool === 'split' && state.files.split.length === 1) {
      const f = state.files.split[0];
      f.arrayBuffer().then(async (buf) => {
        try {
          const n = await window.FPWPDF.pageCount(new Uint8Array(buf));
          $('#splitInfo').textContent = 'This PDF has ' + n + ' pages.';
        } catch (e) { $('#splitInfo').textContent = ''; }
      });
    }
  }

  function addFiles(tool, fileList) {
    for (const f of fileList) state.files[tool].push(f);
    renderList(tool);
  }

  document.querySelectorAll('[data-file]').forEach((input) => {
    input.addEventListener('change', () => {
      addFiles(input.dataset.file, input.files);
      input.value = '';
    });
  });
  document.querySelectorAll('.drop').forEach((drop) => {
    const tool = drop.dataset.drop;
    ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => addFiles(tool, e.dataTransfer.files));
  });

  // ---- tabs --------------------------------------------------------------
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      document.querySelectorAll('.panel').forEach((p) => p.classList.add('hidden'));
      $('#tool-' + tab.dataset.tool).classList.remove('hidden');
      setStatus('');
    });
  });

  $('#imgQuality').addEventListener('input', (e) => { $('#imgQualityVal').textContent = e.target.value + '%'; });

  // ---- runners -----------------------------------------------------------
  async function runImage() {
    const file = state.files.image[0];
    if (!file) return setStatus('Choose an image first.', true);
    const blob = await window.FPWImages.convertImage(file, {
      format: $('#imgFormat').value,
      quality: Number($('#imgQuality').value) / 100,
      maxWidth: Number($('#imgMaxW').value) || null,
      maxHeight: Number($('#imgMaxH').value) || null,
    });
    const info = plan.formatInfo($('#imgFormat').value);
    download(blob, plan.baseName(file.name) + '.' + info.ext);
  }

  async function runImg2Pdf() {
    const files = state.files.img2pdf;
    if (!files.length) return setStatus('Add at least one image.', true);
    const items = [];
    for (const f of files) items.push(await window.FPWImages.imageFileToEmbeddable(f));
    const pdf = await window.FPWPDF.imagesToPdf(items);
    download(new Blob([pdf], { type: 'application/pdf' }), 'filepress-images.pdf');
  }

  async function runMerge() {
    const files = state.files.merge;
    if (files.length < 2) return setStatus('Add at least two PDFs.', true);
    const bufs = [];
    for (const f of files) bufs.push(new Uint8Array(await f.arrayBuffer()));
    const pdf = await window.FPWPDF.mergePdfs(bufs);
    download(new Blob([pdf], { type: 'application/pdf' }), 'filepress-merged.pdf');
  }

  async function runSplit() {
    const file = state.files.split[0];
    if (!file) return setStatus('Choose a PDF first.', true);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const total = await window.FPWPDF.pageCount(bytes);
    const pages = plan.parsePageRanges($('#splitRanges').value, total);
    const pdf = await window.FPWPDF.extractPages(bytes, pages);
    download(new Blob([pdf], { type: 'application/pdf' }), plan.baseName(file.name) + '-pages-' + pages.join('-') + '.pdf');
  }

  async function runPdf2Img() {
    const file = state.files.pdf2img[0];
    if (!file) return setStatus('Choose a PDF first.', true);
    if (!window.pdfjsLib) throw new Error('PDF renderer failed to load');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const format = $('#pdf2imgFormat').value;
    const info = plan.formatInfo(format);
    const scale = Math.min(3, Math.max(1, Number($('#pdf2imgScale').value) || 2));
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width; canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (info.mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      await page.render({ canvasContext: ctx, viewport }).promise;
      const blob = await window.FPWImages.canvasToBlob(canvas, info.mime, 0.92);
      download(blob, plan.baseName(file.name) + '-page-' + i + '.' + info.ext);
    }
  }

  const runners = { image: runImage, img2pdf: runImg2Pdf, merge: runMerge, split: runSplit, pdf2img: runPdf2Img };
  document.querySelectorAll('[data-run]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tool = btn.dataset.run;
      if (!gate()) return;
      btn.disabled = true;
      setStatus('Working locally in your browser…');
      try {
        await runners[tool]();
        afterConversion();
        setStatus('Done — your file was created on this device only.');
      } catch (e) {
        setStatus(e.message || 'Something went wrong.', true);
      } finally {
        btn.disabled = false;
      }
    });
  });

  // ---- unlock modal -------------------------------------------------------
  const modal = $('#unlockModal');
  function openUnlock(text) {
    if (text) $('#unlockText').textContent = text;
    const buy = $('#buyLink');
    if (cfg.buyUrl) {
      buy.href = cfg.buyUrl;
      buy.classList.remove('hidden');
    } else {
      // Active provider has no checkout link configured yet (see config.js):
      // hide the button rather than link nowhere. Key entry still works.
      buy.classList.add('hidden');
    }
    modal.classList.remove('hidden');
  }
  function closeUnlock() { modal.classList.add('hidden'); }
  $('#unlockBtn').addEventListener('click', () => openUnlock('Free plan: ' + cfg.freePerDay + ' conversions a day.'));
  $('#unlockClose').addEventListener('click', closeUnlock);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeUnlock(); });

  $('#activateBtn').addEventListener('click', async () => {
    const key = $('#licenseKey').value;
    const msg = $('#licenseMsg');
    msg.textContent = 'Checking your key…';
    msg.className = 'status';
    const res = await license.verifyLicenseKey(key, {
      provider: cfg.paymentProvider,
      productPermalink: cfg.gumroadProductPermalink,
      dodoApiBase: cfg.dodoApiBase,
      instanceId: license.getStoredInstanceId(localStorage),
    });
    if (res.ok) {
      license.storeUnlock(localStorage, key, {
        provider: cfg.paymentProvider,
        instanceId: res.instanceId || null,
      });
      msg.textContent = '✅ Lifetime unlocked on this device. Thank you!';
      refreshQuotaBadge();
      setTimeout(closeUnlock, 1200);
    } else {
      msg.textContent = '❌ That key could not be verified (' + res.reason.replace(/_/g, ' ') + ').';
      msg.className = 'status error';
    }
  });

  refreshQuotaBadge();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is a bonus */ });
  }
})();
