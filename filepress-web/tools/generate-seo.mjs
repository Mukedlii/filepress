// Generates the programmatic SEO landing pages for FilePress Web.
// Run: node tools/generate-seo.mjs
// Output: <slug>/index.html for every page in seo-pages.mjs, plus
// tools/index.html (hub), sitemap.xml and robots.txt in the app root.
// The converter UI (tabs, panels, unlock modal, scripts) is extracted from
// index.html so every SEO page embeds the exact same working app, with a
// small preset script that pre-selects the tool/format for that page.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, FORMATS } from './seo-pages.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = 'https://filepress-filepress-web.vercel.app';
// Static buy link baked into the generated pages. MUST match the active
// provider's buyUrl in config.js — after flipping the payment provider in
// config.js, update this value and regenerate the pages (see GO-LIVE-DODO.md).
const BUY = 'https://mukedliii.gumroad.com/l/eftqe';

const indexHtml = await readFile(join(ROOT, 'index.html'), 'utf8');

function extract(re, label) {
  const m = indexHtml.match(re);
  if (!m) throw new Error('Could not extract ' + label + ' from index.html');
  return m[0];
}
// Header (brand + quota badge + unlock button).
let header = extract(/<header class="topbar">[\s\S]*?<\/header>/, 'header');
// Converter: tabs + panels + results + status (drop the homepage FAQ section).
let converter = extract(/<nav class="tabs"[\s\S]*?<\/main>/, 'converter')
  .replace(/<\/main>$/, '')
  .replace(/<section class="faq">[\s\S]*?<\/section>/, '');
// Unlock modal.
let modal = extract(/<div id="unlockModal"[\s\S]*?\n<\/div>/, 'modal');
// Scripts block (all local app scripts, in order).
let scripts = extract(/<script src="config\.js"><\/script>[\s\S]*?<script src="app\.js"><\/script>/, 'scripts');

function rootify(html) {
  // Make local asset references work from a one-level-deep directory.
  return html.replace(/(href|src)="(?!https?:|\/|#|data:)/g, '$1="../');
}
header = rootify(header); converter = rootify(converter); modal = rootify(modal); scripts = rootify(scripts);

const F = (k) => FORMATS[k];

// ---------------------------------------------------------------- content --
const PRIVACY = [
  'Most online converters make you upload your file to a stranger’s server. FilePress Web is different: the conversion runs entirely in this browser tab, using JavaScript. Your file is read, converted and saved on your own device — it is never uploaded anywhere, and there is no server that could keep a copy. You can even load this page, go offline, and convert away.',
  'Privacy is the whole point of this tool. The file you drop in never leaves your device: there is no upload, no cloud processing and no account. Everything happens locally in your browser, which you can verify in your browser’s network tab — after the page loads, converting a file produces no network traffic at all.',
  'Because the converter lives in your browser, your documents stay yours. Contracts, ID scans, invoices and family photos are processed on your machine only — nothing is sent to, or stored on, a server. The page even keeps working with the internet switched off.',
];

const FAQS_SHARED = [
  {
    q: 'Are my files uploaded to a server?',
    a: 'No. FilePress Web runs 100% in your browser. The file is read, converted and saved on your own device — nothing is uploaded, and the tool keeps working offline after the first load.',
  },
  {
    q: 'Is this converter really free?',
    a: 'Yes: 3 conversions a day are free, with no account, no watermark and no time limit on the files. A single one-time payment of $19 (no subscription) unlocks unlimited conversions forever.',
  },
  {
    q: 'Is there a file size limit?',
    a: 'There is no server limit, because there is no server. The only limit is your device’s memory — typical photos and documents convert in a second or two.',
  },
  {
    q: 'Do I need to install anything or create an account?',
    a: 'No installation and no sign-up. The page works in any modern browser, and you can optionally add it to your home screen so it behaves like an app — including offline.',
  },
];

function stepsFor(p) {
  switch (p.type) {
    case 'convert':
      return [
        `Drop your ${F(p.from).name} file into the box above, or click “browse” to pick it.`,
        `The output format is already set to ${F(p.to).name}. You can still adjust quality, or set a maximum width/height to shrink the image while converting.`,
        'Click “Convert image” and save the result — the new file is created on your device.',
      ];
    case 'compress':
      return [
        'Drop your image into the box above, or click “browse” to pick it.',
        p.to === 'png'
          ? 'The output is set to PNG. For PNG, the biggest savings usually come from also setting a maximum width or height — a smaller picture is a smaller file.'
          : `The output format is ${F(p.to).name} and the quality slider is pre-set to ${p.quality}% — a good balance of size and looks. Lower it for an even smaller file.`,
        'Click “Convert image” and save the compressed result.',
      ];
    case 'resize':
      return [
        'Drop your image into the box above, or click “browse” to pick it.',
        'Enter a maximum width and/or height in pixels. The image is scaled down to fit — its proportions are kept, and it is never enlarged.',
        'Click “Convert image” and save the resized file.',
      ];
    case 'img2pdf':
      return [
        'Drop one or more images into the box above, or click “browse” to pick them.',
        'Each image becomes one page of the PDF, in the order listed. Remove any file with the ✕ button.',
        'Click “Make PDF” and save the finished document.',
      ];
    case 'merge':
      return [
        'Drop two or more PDF files into the box above, or click “browse” to pick them.',
        'The files are merged in the order listed — remove any file with the ✕ button.',
        'Click “Merge PDFs” and save the combined document.',
      ];
    case 'split':
    case 'extract':
      return [
        'Drop your PDF into the box above — its page count appears automatically.',
        'Type which pages you want, using ranges like 1-3,5,8.',
        'Click “Extract pages” and save the new, smaller PDF.',
      ];
    case 'pdf2img':
      return [
        'Drop your PDF into the box above, or click “browse” to pick it.',
        `The output format is already set to ${F(p.to).name.toUpperCase() === 'JPG' ? 'JPG' : 'PNG'}. The scale controls sharpness: 2 is a good default (about 144 DPI).`,
        'Click “Render pages as images” — every page downloads as its own image file.',
      ];
    default:
      return [
        'Drop your file into the box above, or click “browse” to pick it.',
        'Choose your output format and any options (quality, maximum size).',
        'Click the convert button and save the result from your device.',
      ];
  }
}

function qualityFaq(p) {
  if (p.type === 'convert') {
    const from = F(p.from), to = F(p.to);
    let a;
    if (p.to === 'png') {
      a = `No. PNG is lossless, so converting ${from.name} to PNG keeps the decoded picture pixel-for-pixel. Note the file will usually get bigger, not smaller — PNG trades size for exactness.`;
    } else if (p.from === 'png' && p.to === 'jpg') {
      a = 'Almost none that you can see. JPG uses lossy compression, so a tiny amount of fine detail is discarded — at the default 85% quality this is invisible in photos and screenshots, while the file often shrinks by 70–90%. One visible change: transparent areas become white, because JPG has no transparency.';
    } else if (p.to === 'jpg') {
      a = `Very little. JPG is a lossy format, so some fine detail is discarded; at the default 85% quality the difference is hard to spot, and in return the file is far smaller than the ${from.name} original. Transparent areas, if any, are placed on a white background.`;
    } else {
      a = `WebP’s lossy mode behaves like JPG: a small amount of fine detail is traded for a much smaller file. At the default 85% quality the result looks the same to the eye — and unlike JPG, WebP keeps any transparency in your ${from.name} file.`;
    }
    if (p.from === 'gif') a += ' Also remember: an animated GIF is converted using its first frame.';
    if (p.from === 'svg') a += ' Because SVG is a vector format, the output is rendered at the SVG’s own pixel size; give the SVG a large width/height if you need a big raster image.';
    if (p.from === 'avif') a += ' Decoding AVIF happens in your browser, so use a current version of Chrome, Edge or Firefox.';
    return { q: `Does converting ${from.name} to ${to.name} lose quality?`, a };
  }
  if (p.type === 'compress') {
    return {
      q: 'How much smaller will my file get?',
      a: p.to === 'png'
        ? 'PNG is lossless, so re-saving alone rarely shrinks it much. The real wins come from resizing: halving the width and height cuts the file to roughly a quarter. If you can accept a photo-style format, converting to JPG or WebP shrinks files far more aggressively.'
        : 'It depends on the image, but photos typically shrink by 50–80% at the quality levels used here, with no visible difference on screen. Images with large flat areas compress less; detailed photos compress more.',
    };
  }
  if (p.type === 'resize') {
    return {
      q: 'Will resizing distort my picture?',
      a: 'No. The aspect ratio is always preserved: the image is scaled down until it fits inside the maximum width and height you set. It is never stretched, squashed or enlarged.',
    };
  }
  if (p.type === 'img2pdf') {
    return {
      q: 'How are the PDF pages sized?',
      a: 'Each image becomes one page, sized to the image itself (at roughly 96 DPI), so nothing is cropped or stretched. A mix of portrait and landscape images is fine — every page keeps its own proportions.',
    };
  }
  if (p.type === 'merge') {
    return {
      q: 'Does merging change the quality of my PDFs?',
      a: 'No. Pages are copied into the new file exactly as they are — text stays selectable, images keep their resolution and links keep working. Nothing is re-rendered or compressed.',
    };
  }
  if (p.type === 'split' || p.type === 'extract') {
    return {
      q: 'Does extracting pages change my original PDF?',
      a: 'No. Your original file is never modified. A brand-new PDF is created containing only the pages you selected, copied exactly as they were.',
    };
  }
  if (p.type === 'pdf2img') {
    return {
      q: 'What resolution will the images have?',
      a: 'The scale setting controls it: scale 1 renders at about 72 DPI, scale 2 (the default) at about 144 DPI, and scale 3 at about 216 DPI — sharp enough for print and OCR. PNG keeps text crisper; JPG makes smaller files.',
    };
  }
  return FAQS_SHARED[3];
}

function bodyFor(p, i) {
  const paras = [];
  if (p.type === 'convert') {
    const from = F(p.from), to = F(p.to);
    paras.push(`This free ${from.name} to ${to.name} converter changes your file’s format right in your browser. ${from.name} is ${from.blurb}, and it is commonly used for ${from.use}. ${to.name}, on the other hand, is ${to.blurb} — the format people pick for ${to.use}.`);
    paras.push(`People convert ${from.name} to ${to.name} when the file has to fit a tool, a website or an inbox that prefers ${to.name}, or when ${to.trait} matters more than what ${from.name} offers. Whatever your reason, the conversion itself takes a second or two and the result downloads straight from this page.`);
  } else if (p.type === 'compress') {
    const to = F(p.to);
    paras.push(p.to === 'png'
      ? 'PNG files are famously heavy: lossless compression keeps every pixel, and the bill comes due in megabytes. That hurts when a form caps uploads at 2 MB or an email bounces. This tool re-encodes your PNG in the browser — and if you also cap the dimensions, the savings stack up fast.'
      : `Big images slow down websites, clog inboxes and bounce off upload forms with size limits. This compressor re-encodes your image as ${to.name} — ${to.blurb} — at a quality level that keeps it looking right while cutting the file size dramatically.`);
    paras.push('Unlike most compressors, nothing is uploaded: the squeezing happens on your own device, so even sensitive screenshots and documents are safe to compress here.');
  } else if (p.type === 'resize') {
    paras.push('Sometimes an image is simply too big: a profile-photo uploader wants 500×500, a marketplace caps width at 1600 pixels, or a 6000-pixel phone photo needs to fit a document. This resizer scales your image down to the maximum width and height you choose — proportions intact, in your browser.');
    paras.push(p.to
      ? `The resized image is saved as ${F(p.to).name}, so one step both shrinks the dimensions and puts the file in the format most tools expect.`
      : 'You can keep the original format family by choosing JPG, PNG or WebP as the output — one step resizes and converts at the same time.');
  } else if (p.type === 'img2pdf') {
    const fromTxt = p.from ? `${F(p.from).name} images` : 'images';
    paras.push(`Turning ${fromTxt} into a PDF is the standard way to send scans, receipts, signed forms and photo sets as one tidy document. This tool builds the PDF in your browser: every image becomes a page, in the order you list them, sized to the image so nothing is cropped.`);
    paras.push(p.from === 'svg'
      ? 'SVG files are rendered at their own pixel size before being placed on the page, so logos and diagrams stay clean. The finished PDF downloads from this page — your graphics never touch a server.'
      : 'The finished PDF downloads straight from this page. Because everything runs locally, even personal documents — contracts, ID scans, medical forms — never touch a server.');
  } else if (p.type === 'merge') {
    paras.push('One PDF is easier to email, upload and archive than five. This merger combines as many PDFs as you like into a single document, in the order you choose — invoices with their receipts, contracts with their annexes, certificates into one application pack.');
    paras.push('The pages are copied exactly, not re-rendered: text stays selectable, images keep their resolution, and the merged file is created on your device without any upload.');
  } else if (p.type === 'split' || p.type === 'extract') {
    paras.push(p.type === 'split'
      ? 'A 200-page report is no use when someone only needs pages 4 to 6. This tool splits a PDF by extracting exactly the pages you specify — single pages and ranges can be mixed, like 1-3,5,8 — into a new, small PDF.'
      : 'Often you do not need the whole document — just the signed page, the certificate, or one chapter. This tool extracts the pages you pick from a PDF and saves them as a new file, leaving the original untouched.');
    paras.push('Everything runs in your browser, so even confidential documents — bank statements, contracts, medical records — can be split without being uploaded anywhere.');
  } else if (p.type === 'pdf2img') {
    paras.push(`Sometimes a PDF page needs to become a picture: to post it, insert it into a slide, or preview it where PDFs are not welcome. This tool renders every page of your PDF as a ${F(p.to).name.toUpperCase() === 'JPG' ? 'JPG' : 'PNG'} image, right in your browser, at a resolution you control.`);
    paras.push(p.to === 'jpg'
      ? 'JPG keeps the files small and compatible with everything. If you need crisper text or transparency-free exactness for further editing, the PNG version of this tool is one click away in the format selector.'
      : 'PNG keeps text and line art perfectly crisp, which makes it the right choice for further editing, OCR or archiving. If smaller files matter more than crispness, switch the format selector to JPG.');
  } else { // generic-image
    paras.push(p.to
      ? `This converter turns almost any image — JPG, PNG, WebP, GIF, BMP, SVG or AVIF — into ${F(p.to).name}, in your browser. ${F(p.to).name} is ${F(p.to).blurb}, which is why it is the safe choice for ${F(p.to).use}.`
      : 'This converter changes images between JPG, PNG and WebP — and reads GIF, BMP, SVG and AVIF too — entirely in your browser. Pick the format that fits your purpose: JPG for photos and compatibility, PNG for transparency and exact pixels, WebP for the smallest modern files.');
    paras.push('Quality and maximum dimensions are under your control, so the same tool also compresses and resizes. And because nothing is uploaded, it is safe for screenshots and documents you would never send to a random server.');
  }
  paras.push(PRIVACY[i % PRIVACY.length]);
  return paras;
}

function metaFor(p) {
  if (p.type === 'convert') {
    const from = F(p.from), to = F(p.to);
    return {
      title: p.title || `${from.name} to ${to.name} Converter — Free, Private, No Upload | FilePress Web`,
      h1: p.h1 || `Convert ${from.name} to ${to.name} — right in your browser`,
      desc: `Convert ${from.name} to ${to.name} online for free, 100% in your browser. Your file never leaves your device — no upload, no sign-up. Works offline.`,
    };
  }
  if (p.type === 'img2pdf' && p.from) {
    const from = F(p.from);
    return {
      title: p.title,
      h1: p.h1,
      desc: `Turn ${from.name} images into a single PDF online for free — entirely in your browser. No uploads, no sign-up; your images never leave your device.`,
    };
  }
  const descs = {
    'compress-image': 'Compress images online for free, 100% in your browser. Smaller JPG, PNG and WebP files with no uploads and no sign-up.',
    'compress-jpg': 'Reduce JPG file size online for free. Compression runs in your browser — your photos are never uploaded. No sign-up, works offline.',
    'compress-png': 'Shrink PNG files online for free, in your browser. Re-encode and resize PNGs without uploading them anywhere.',
    'compress-webp': 'Make WebP files smaller online for free. Compression runs locally in your browser — no uploads, no account.',
    'resize-image': 'Resize images online for free: set a max width or height and save the result — all in your browser, nothing is uploaded.',
    'resize-jpg': 'Change JPG dimensions online for free. Resize in your browser with proportions kept — no uploads, no sign-up.',
    'resize-png': 'Change PNG dimensions online for free. Resize in your browser with proportions kept — no uploads, no sign-up.',
    'resize-webp': 'Change WebP dimensions online for free. Resize in your browser with proportions kept — no uploads, no sign-up.',
    'images-to-pdf': 'Combine multiple images into one PDF online for free, 100% in your browser. No uploads — your images never leave your device.',
    'image-to-pdf': 'Convert a single image into a PDF online for free, privately in your browser. No upload, no account, works offline.',
    'merge-pdf': 'Merge multiple PDF files into one online for free — in your browser, with no uploads. Pages are copied exactly; order is yours to choose.',
    'split-pdf': 'Split a PDF online for free: extract pages and ranges (e.g. 1-3,5,8) into a new PDF, privately in your browser.',
    'extract-pdf-pages': 'Extract selected pages from a PDF and save them as a new file — free, in your browser, without uploading the document.',
    'pdf-to-jpg': 'Convert PDF pages to JPG images online for free. Rendering happens in your browser at up to ~216 DPI — no uploads.',
    'pdf-to-png': 'Convert PDF pages to crisp PNG images online for free. Rendering happens in your browser — no uploads, no sign-up.',
    'pdf-to-images': 'Export every page of a PDF as an image (PNG or JPG) online for free, entirely in your browser.',
    'image-converter': 'Free online image converter for JPG, PNG, WebP, GIF, BMP, SVG and AVIF — 100% in your browser, files never leave your device.',
    'jpg-converter': 'Convert any image to JPG online for free, in your browser. No uploads, no watermark, no sign-up.',
    'png-converter': 'Convert any image to PNG online for free, in your browser. Lossless output with transparency kept — no uploads.',
    'webp-converter': 'Convert any image to WebP online for free, in your browser. Smaller files, transparency kept — no uploads.',
    'reduce-image-size': 'Reduce image file size online for free: compress and resize in your browser. Your images are never uploaded.',
  };
  return { title: p.title, h1: p.h1, desc: descs[p.slug] || descs['images-to-pdf'] };
}

function presetFor(p) {
  const preset = {};
  if (p.type === 'convert' || p.type === 'generic-image') { preset.tool = 'image'; if (p.to) preset.imgFormat = p.to; }
  if (p.type === 'compress') { preset.tool = 'image'; if (p.to) preset.imgFormat = p.to; if (p.quality) preset.quality = p.quality; }
  if (p.type === 'resize') { preset.tool = 'image'; if (p.to) preset.imgFormat = p.to; preset.focusSize = true; }
  if (p.type === 'img2pdf') preset.tool = 'img2pdf';
  if (p.type === 'merge') preset.tool = 'merge';
  if (p.type === 'split' || p.type === 'extract') preset.tool = 'split';
  if (p.type === 'pdf2img') { preset.tool = 'pdf2img'; if (p.to) preset.pdf2imgFormat = p.to; }
  return preset;
}

const CATEGORY = {
  convert: 'Image converters', compress: 'Compress & resize', resize: 'Compress & resize',
  img2pdf: 'Images to PDF', merge: 'PDF tools', split: 'PDF tools', extract: 'PDF tools',
  pdf2img: 'PDF tools', 'generic-image': 'Image converters',
};
function relatedFor(p) {
  const same = PAGES.filter((x) => x.slug !== p.slug && CATEGORY[x.type] === CATEGORY[p.type]);
  const cross = PAGES.filter((x) => x.slug !== p.slug && CATEGORY[x.type] !== CATEGORY[p.type]
    && ((p.from && x.slug.includes(p.from)) || (p.to && x.slug.startsWith(p.to + '-'))));
  const seen = new Set(); const out = [];
  for (const x of [...same, ...cross]) { if (!seen.has(x.slug)) { seen.add(x.slug); out.push(x); } if (out.length >= 6) break; }
  return out;
}

function labelFor(p) {
  if (p.type === 'convert') return `${F(p.from).name} to ${F(p.to).name}`;
  return metaFor(p).h1.replace(/ —.*$/, '').replace(/^Convert /, '').replace(/^./, (c) => c.toUpperCase());
}

function pageHtml(p, i) {
  const meta = metaFor(p);
  const url = `${BASE}/${p.slug}/`;
  const paras = bodyFor(p, i);
  const steps = stepsFor(p);
  const faqs = [qualityFaq(p), FAQS_SHARED[i % FAQS_SHARED.length], FAQS_SHARED[(i + 2) % FAQS_SHARED.length]]
    .filter((v, idx, arr) => arr.findIndex((x) => x.q === v.q) === idx).slice(0, 3);
  const related = relatedFor(p);
  const preset = presetFor(p);
  const faqLd = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
  const appLd = {
    '@context': 'https://schema.org', '@type': 'WebApplication',
    name: `FilePress Web — ${meta.h1}`, applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any (browser)', url,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: '3 free conversions a day; $19 one-time lifetime unlock.' },
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google-site-verification" content="xtQNSWxRQycvpgzCD8rIIANLw_yJxpXppKsrpI6epdU">
<title>${meta.title}</title>
<meta name="description" content="${meta.desc}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${meta.desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<link rel="manifest" href="../manifest.webmanifest">
<meta name="theme-color" content="#0f6b4f">
<link rel="icon" type="image/svg+xml" href="../icons/icon.svg">
<link rel="icon" type="image/png" sizes="192x192" href="../icons/icon-192.png">
<link rel="apple-touch-icon" href="../icons/icon-192.png">
<link rel="stylesheet" href="../styles.css">
<script type="application/ld+json">${JSON.stringify(appLd)}</script>
<script type="application/ld+json">${JSON.stringify(faqLd)}</script>
</head>
<body>
${header}
<main>
  <section class="hero">
    <h1>${meta.h1}</h1>
    <p>${paras[0]}</p>
  </section>
${converter}
  <section class="faq">
    <h2>How it works</h2>
    <ol>
${steps.map((s) => `      <li>${s}</li>`).join('\n')}
    </ol>
${paras.slice(1).map((t) => `    <p>${t}</p>`).join('\n')}
    <h2>Frequently asked questions</h2>
${faqs.map((f) => `    <h3>${f.q}</h3>\n    <p>${f.a}</p>`).join('\n')}
    <h2>More free tools</h2>
    <ul>
${related.map((r) => `      <li><a href="../${r.slug}/">${labelFor(r)}</a></li>`).join('\n')}
      <li><a href="../tools/">All FilePress Web tools</a></li>
      <li><a href="../">FilePress Web — the full converter</a></li>
    </ul>
    <p>Free: 3 conversions a day. <a href="${BUY}" target="_blank" rel="noopener">Unlock unlimited conversions forever for a one-time $19</a> — no subscription.</p>
  </section>
</main>
<footer>
  <p>FilePress Web — files are processed locally in your browser and are never sent anywhere.</p>
</footer>
${modal}
${scripts}
<script>
(function () {
  var preset = ${JSON.stringify(preset)};
  var tab = document.querySelector('.tab[data-tool="' + preset.tool + '"]');
  if (tab) tab.click();
  if (preset.imgFormat) document.querySelector('#imgFormat').value = preset.imgFormat;
  if (preset.quality) {
    var q = document.querySelector('#imgQuality');
    q.value = preset.quality;
    q.dispatchEvent(new Event('input'));
  }
  if (preset.pdf2imgFormat) document.querySelector('#pdf2imgFormat').value = preset.pdf2imgFormat;
  if (preset.focusSize) {
    var w = document.querySelector('#imgMaxW');
    if (w) w.placeholder = 'e.g. 800';
    var h = document.querySelector('#imgMaxH');
    if (h) h.placeholder = 'e.g. 600';
  }
})();
</script>
</body>
</html>
`;
}

// ------------------------------------------------------------------ build --
let count = 0;
for (let i = 0; i < PAGES.length; i++) {
  const p = PAGES[i];
  const dir = join(ROOT, p.slug);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), pageHtml(p, i));
  count++;
}

// Hub page.
const cats = {};
for (const p of PAGES) (cats[CATEGORY[p.type]] ||= []).push(p);
const hubBody = Object.entries(cats).map(([cat, ps]) => `
    <h2>${cat}</h2>
    <ul>
${ps.map((p) => `      <li><a href="../${p.slug}/">${labelFor(p)}</a> — ${metaFor(p).desc}</li>`).join('\n')}
    </ul>`).join('\n');
const hub = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google-site-verification" content="xtQNSWxRQycvpgzCD8rIIANLw_yJxpXppKsrpI6epdU">
<title>All Tools — FilePress Web | Free Private Online Converters</title>
<meta name="description" content="Every FilePress Web tool: image converters, compressors, resizers, images-to-PDF, PDF merge, split and PDF-to-image — all free and 100% in your browser.">
<link rel="canonical" href="${BASE}/tools/">
<link rel="manifest" href="../manifest.webmanifest">
<meta name="theme-color" content="#0f6b4f">
<link rel="icon" type="image/svg+xml" href="../icons/icon.svg">
<link rel="stylesheet" href="../styles.css">
</head>
<body>
${header}
<main>
  <section class="hero">
    <h1>All FilePress Web tools</h1>
    <p>Every tool below runs 100% in your browser — your files never leave your device.
       Free: <strong>3 conversions a day</strong>. One $19 payment unlocks unlimited conversions forever.
       Or open the <a href="../">full converter</a> and pick a tool there.</p>
  </section>
  <section class="faq">
${hubBody}
    <p><a href="${BUY}" target="_blank" rel="noopener">Unlock unlimited conversions — one-time $19</a></p>
  </section>
</main>
<footer>
  <p>FilePress Web — files are processed locally in your browser and are never sent anywhere.</p>
</footer>
<script src="../config.js"></script>
<script>
  // The hub has no converter UI, so app.js does not apply here; the header
  // unlock button simply opens the active provider's product page (config.js).
  document.querySelector('#unlockBtn').addEventListener('click', function () {
    window.open(window.FPW_CONFIG.buyUrl, '_blank', 'noopener');
  });
</script>
</body>
</html>
`;
await mkdir(join(ROOT, 'tools'), { recursive: true });
await writeFile(join(ROOT, 'tools', 'index.html'), hub);

// Sitemap + robots.
const urls = [`${BASE}/`, `${BASE}/tools/`, ...PAGES.map((p) => `${BASE}/${p.slug}/`)];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`;
await writeFile(join(ROOT, 'sitemap.xml'), sitemap);
await writeFile(join(ROOT, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);

console.log(`Generated ${count} SEO pages + hub (${urls.length} sitemap URLs)`);
