'use strict';
/* MarkCheck — client-side AI-content marking inspector.
   Parses C2PA (Content Credentials) JUMBF manifest stores and common
   generator metadata directly from file bytes. Runs in the browser and in
   Node (for tests). It detects the PRESENCE and readable fields of a
   manifest; it does NOT cryptographically verify signatures or trust
   chains, and it cannot detect pixel-level watermarks (e.g. SynthID). */
(function (global) {

// ---------- tiny CBOR decoder ----------
function cborDecode(bytes, state) {
  state = state || { i: 0 };
  function readUint(n) { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + bytes[state.i++]; return v; }
  function arg(ai) {
    if (ai < 24) return ai;
    if (ai === 24) return readUint(1);
    if (ai === 25) return readUint(2);
    if (ai === 26) return readUint(4);
    if (ai === 27) return readUint(8);
    if (ai === 31) return -1;
    throw new Error('CBOR reserved');
  }
  const b = bytes[state.i++];
  const major = b >> 5, ai = b & 31;
  if (major === 0) return arg(ai);
  if (major === 1) return -1 - arg(ai);
  if (major === 2) { const n = arg(ai); const out = bytes.slice(state.i, state.i + n); state.i += n; return out; }
  if (major === 3) { const n = arg(ai); const out = new TextDecoder().decode(bytes.slice(state.i, state.i + n)); state.i += n; return out; }
  if (major === 4) { const n = arg(ai); const out = []; if (n === -1) { while (bytes[state.i] !== 0xff) out.push(cborDecode(bytes, state)); state.i++; } else for (let k = 0; k < n; k++) out.push(cborDecode(bytes, state)); return out; }
  if (major === 5) { const n = arg(ai); const out = {}; if (n === -1) { while (bytes[state.i] !== 0xff) { const k = cborDecode(bytes, state); out[String(k)] = cborDecode(bytes, state); } state.i++; } else for (let k = 0; k < n; k++) { const key = cborDecode(bytes, state); out[String(key)] = cborDecode(bytes, state); } return out; }
  if (major === 6) { arg(ai); return cborDecode(bytes, state); } // tag: unwrap
  // major 7: simple/float
  if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null; if (ai === 23) return undefined;
  if (ai === 25) { const h = readUint(2); const sign = (h & 0x8000) ? -1 : 1; const exp = (h >> 10) & 0x1f; const frac = h & 0x3ff; if (exp === 0) return sign * frac * Math.pow(2, -24); if (exp === 31) return frac ? NaN : sign * Infinity; return sign * (1 + frac / 1024) * Math.pow(2, exp - 15); }
  if (ai === 26) { const u = readUint(4); const buf = new DataView(new Uint8Array([u >>> 24 & 255, u >>> 16 & 255, u >>> 8 & 255, u & 255]).buffer); return buf.getFloat32(0); }
  if (ai === 27) { const hi = readUint(4), lo = readUint(4); const buf = new DataView(new Uint8Array([hi >>> 24 & 255, hi >>> 16 & 255, hi >>> 8 & 255, hi & 255, lo >>> 24 & 255, lo >>> 16 & 255, lo >>> 8 & 255, lo & 255]).buffer); return buf.getFloat64(0); }
  return undefined;
}

// ---------- JUMBF walker ----------
function u32be(b, o) { return (b[o] * 16777216 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0; }
function u64be(b, o) { return u32be(b, o) * 4294967296 + u32be(b, o + 4); }
function boxType(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

function walkBoxes(bytes, start, end, depth, out) {
  let o = start;
  while (o + 8 <= end) {
    let len = u32be(bytes, o);
    let header = 8;
    if (len === 1) { len = u64be(bytes, o + 8); header = 16; }
    else if (len === 0) { len = end - o; }
    if (len < header || o + len > end) break;
    const type = boxType(bytes, o + header - 4);
    const contentStart = o + header, contentEnd = o + len;
    const node = { type, start: contentStart, end: contentEnd, label: null, children: [] };
    if (type === 'jumb') {
      // first child must be jumd
      if (contentStart + 8 <= contentEnd && boxType(bytes, contentStart + 4) === 'jumd') {
        const dStart = contentStart + 8;
        const dLen = u32be(bytes, contentStart);
        const toggles = bytes[dStart + 16];
        if (toggles & 2) { // label present
          let s = '', p = dStart + 17;
          while (p < contentStart + dLen && bytes[p] !== 0) { s += String.fromCharCode(bytes[p]); p++; }
          node.label = s;
        }
        node.children = [];
        walkBoxes(bytes, contentStart + dLen, contentEnd, depth + 1, node.children);
      }
    }
    out.push(node);
    if (type === 'jumb' && depth < 6) { /* children already walked */ }
    o += len;
  }
  return out;
}
function flatten(nodes, acc) {
  acc = acc || [];
  for (const n of nodes) { acc.push(n); if (n.children) flatten(n.children, acc); }
  return acc;
}

// ---------- C2PA extraction from a JUMBF byte range ----------
function parseC2paStore(bytes) {
  const roots = [];
  walkBoxes(bytes, 0, bytes.length, 0, roots);
  const all = flatten(roots);
  const result = { found: false, manifests: 0, claimGenerator: null, generatorInfo: null, instanceID: null, title: null, actions: [], assertionLabels: [], signaturePresent: false };
  const manifestBoxes = all.filter(n => n.type === 'jumb' && n.label && (n.label.indexOf('c2pa') === 0 || n.label.indexOf('urn:c2pa:') === 0) && n.children.some(c => c.type === 'c2cl'));
  const claimBoxes = all.filter(n => n.type === 'c2cl');
  if (!claimBoxes.length && !all.some(n => n.type === 'jumb' && n.label === 'c2pa')) return result;
  result.found = true;
  result.manifests = Math.max(manifestBoxes.length, claimBoxes.length ? 1 : 0);
  result.signaturePresent = all.some(n => n.type === 'c2cs');
  result.assertionLabels = all.filter(n => n.type === 'jumb' && n.label && n.label.indexOf('c2pa.') === 0 && n.label !== 'c2pa.assertions').map(n => n.label);
  for (const cb of claimBoxes) {
    try {
      const claim = cborDecode(bytes.slice(cb.start, cb.end));
      if (claim && typeof claim === 'object') {
        if (claim.claim_generator) result.claimGenerator = String(claim.claim_generator);
        if (Array.isArray(claim.claim_generator_info) && claim.claim_generator_info[0]) {
          const g = claim.claim_generator_info[0];
          result.generatorInfo = { name: g.name ? String(g.name) : null, version: g.version ? String(g.version) : null };
        }
        if (claim.instanceID) result.instanceID = String(claim.instanceID);
        if (claim.title) result.title = String(claim.title);
      }
    } catch (e) { /* unreadable claim: presence still counts */ }
  }
  for (const n of all) {
    if (n.type === 'jumb' && n.label && n.label.indexOf('c2pa.actions') === 0 && n.children.length === 0) {
      // assertion payload is the box content after its jumd — handled below via raw scan
    }
  }
  // Assertion payloads: a jumb assertion box's content after jumd is the data.
  for (const n of all) {
    if (n.type === 'jumb' && n.label && n.label.indexOf('c2pa.actions') === 0) {
      // find payload start: content begins with jumd box; payload follows it
      try {
        const firstLen = u32be(bytes, n.start);
        const payload = bytes.slice(n.start + firstLen, n.end);
        const a = cborDecode(payload);
        if (a && Array.isArray(a.actions)) {
          for (const act of a.actions) {
            result.actions.push({
              action: act.action ? String(act.action) : null,
              digitalSourceType: act.digitalSourceType ? String(act.digitalSourceType).split('/').pop() : null,
              softwareAgent: act.softwareAgent ? String(act.softwareAgent) : null,
              when: act.when ? String(act.when) : null
            });
          }
        }
      } catch (e) { /* ignore */ }
    }
  }
  return result;
}

// ---------- metadata helpers ----------
const AI_MARKERS = [
  'dall-e', 'dall·e', 'dalle', 'midjourney', 'stable diffusion', 'automatic1111',
  'comfyui', 'adobe firefly', 'firefly', 'imagen', 'openai', 'trainedalgorithmicmedia',
  'algorithmicmedia', 'invokeai', 'novelai', 'leonardo.ai', 'ideogram', 'flux',
  'stable-diffusion', 'sdxl', 'gpt-4o', 'image generator', 'ai generated', 'synthid'
];
function scanSignals(texts) {
  const hits = [];
  for (const t of texts) {
    if (!t) continue;
    const low = String(t).toLowerCase();
    for (const m of AI_MARKERS) if (low.indexOf(m) !== -1 && hits.indexOf(m) === -1) hits.push(m);
  }
  return hits;
}
function parseTiff(bytes, base) {
  const out = {};
  try {
    const le = bytes[base] === 0x49 && bytes[base + 1] === 0x49;
    const u16 = o => le ? (bytes[o] | bytes[o + 1] << 8) : (bytes[o] << 8 | bytes[o + 1]);
    const u32 = o => le ? (bytes[o] | bytes[o + 1] << 8 | bytes[o + 2] << 16 | bytes[o + 3] * 16777216) : (bytes[o] * 16777216 + (bytes[o + 1] << 16) + (bytes[o + 2] << 8) + bytes[o + 3]);
    if (u16(base + 2) !== 42) return out;
    let ifd = base + u32(base + 4);
    const tags = { 0x010e: 'description', 0x0131: 'software', 0x013b: 'artist', 0x02bc: 'xmp', 0x0110: 'model', 0x010f: 'make' };
    for (let dir = 0; dir < 3 && ifd > base && ifd + 2 < bytes.length; dir++) {
      const count = u16(ifd);
      for (let i = 0; i < count; i++) {
        const e = ifd + 2 + i * 12; if (e + 12 > bytes.length) break;
        const tag = u16(e), type = u16(e + 2), num = u32(e + 4);
        const name = tags[tag]; if (!name) continue;
        const size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 4][type] || 1;
        const total = size * num;
        const off = total <= 4 ? e + 8 : base + u32(e + 8);
        if (off + Math.min(total, 4096) > bytes.length) continue;
        if (type === 2) { let s = ''; for (let k = 0; k < num && bytes[off + k]; k++) s += String.fromCharCode(bytes[off + k]); out[name] = s; }
        else if (name === 'xmp') { out.xmp = new TextDecoder().decode(bytes.slice(off, off + Math.min(total, 65536))); }
      }
      ifd = base + u32(ifd + 2 + count * 12);
    }
  } catch (e) { /* partial EXIF is fine */ }
  return out;
}

// ---------- per-format inspectors ----------
function inspectJpeg(bytes) {
  const r = { format: 'JPEG', texts: [], meta: {}, jumbfParts: [] };
  let o = 2;
  const groups = {};
  while (o + 4 <= bytes.length) {
    if (bytes[o] !== 0xff) break;
    const marker = bytes[o + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { o += 2; continue; }
    const len = (bytes[o + 2] << 8) + bytes[o + 3];
    const seg = bytes.slice(o + 4, o + 2 + len);
    if (marker === 0xe1) { // APP1
      const head = String.fromCharCode.apply(null, Array.from(seg.slice(0, 6)));
      if (head === 'Exif\0\0') Object.assign(r.meta, parseTiff(seg, 6));
      else { const t = new TextDecoder().decode(seg.slice(0, Math.min(seg.length, 65536))); if (t.indexOf('<x:xmpmeta') !== -1 || t.indexOf('xmp') !== -1) r.texts.push(t); }
    } else if (marker === 0xeb) { // APP11 JUMBF
      if (seg.length > 4) {
        const ci = (seg[0] << 8) + seg[1], en = (seg[2] << 8) + seg[3];
        (groups[ci] = groups[ci] || []).push({ en, data: seg.slice(4) });
      }
    } else if (marker === 0xfe) { // COM
      r.texts.push(new TextDecoder().decode(seg));
    } else if (marker === 0xed) { // APP13/IPTC-ish
      r.texts.push(new TextDecoder().decode(seg.slice(0, Math.min(seg.length, 8192))));
    }
    o += 2 + len;
  }
  for (const ci of Object.keys(groups)) {
    const parts = groups[ci].sort((a, b) => a.en - b.en);
    let total = 0; for (const p of parts) total += p.data.length;
    const joined = new Uint8Array(total); let p0 = 0;
    for (const p of parts) { joined.set(p.data, p0); p0 += p.data.length; }
    r.jumbfParts.push(joined);
  }
  if (r.meta.xmp) { r.texts.push(r.meta.xmp); delete r.meta.xmp; }
  if (r.meta.software) r.texts.push(r.meta.software);
  if (r.meta.description) r.texts.push(r.meta.description);
  return r;
}

function readChunks(bytes) {
  const chunks = []; let o = 8;
  while (o + 12 <= bytes.length) {
    const len = u32be(bytes, o);
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    chunks.push({ type, data: bytes.slice(o + 8, o + 8 + len) });
    o += 12 + len;
  }
  return chunks;
}
async function inflate(data) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([data]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return null;
}
async function inspectPng(bytes) {
  const r = { format: 'PNG', texts: [], meta: {}, jumbfParts: [], textChunks: {} };
  for (const ch of readChunks(bytes)) {
    if (ch.type === 'tEXt' || ch.type === 'iTXt' || ch.type === 'zTXt') {
      let d = ch.data;
      const nul = d.indexOf(0); if (nul === -1) continue;
      const key = new TextDecoder().decode(d.slice(0, nul));
      let val = null;
      if (ch.type === 'tEXt') val = d.slice(nul + 1);
      else if (ch.type === 'zTXt') { const raw = d.slice(nul + 2); const inf = await inflate(raw); if (inf) val = inf; }
      else { // iTXt: keyword\0 compflag compmethod lang\0 translated\0 text
        let p = nul + 1; const compFlag = d[p]; p += 2;
        while (p < d.length && d[p] !== 0) p++; p++;
        while (p < d.length && d[p] !== 0) p++; p++;
        val = d.slice(p);
        if (compFlag === 1) { const inf = await inflate(val); if (inf) val = inf; }
        if (key === 'c2pa' && val) r.jumbfParts.push(val);
      }
      if (val) {
        const text = new TextDecoder().decode(val.slice(0, Math.min(val.length, 65536)));
        r.textChunks[key] = text.length > 400 ? text.slice(0, 400) + '…' : text;
        r.texts.push(key + ': ' + text);
        if (key === 'Software') r.meta.software = text;
        if (key === 'Description') r.meta.description = text;
      }
    }
  }
  return r;
}
function inspectWebp(bytes) {
  const r = { format: 'WebP', texts: [], meta: {}, jumbfParts: [] };
  let o = 12;
  while (o + 8 <= bytes.length) {
    const type = String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    const len = bytes[o + 4] | bytes[o + 5] << 8 | bytes[o + 6] << 16 | bytes[o + 7] * 16777216;
    const data = bytes.slice(o + 8, o + 8 + len);
    if (type === 'EXIF') { const m = parseTiff(data, 0); Object.assign(r.meta, m); if (m.software) r.texts.push(m.software); }
    if (type === 'XMP ') r.texts.push(new TextDecoder().decode(data.slice(0, Math.min(data.length, 65536))));
    o += 8 + len + (len % 2);
  }
  return r;
}

// ---------- main entry ----------
async function checkFile(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let r = null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) r = inspectJpeg(bytes);
  else if (bytes[0] === 0x89 && bytes[1] === 0x50) r = await inspectPng(bytes);
  else if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) r = inspectWebp(bytes);
  else return { ok: false, error: 'Unsupported file type — please use a JPEG, PNG or WebP image.' };

  let c2pa = { found: false };
  for (const part of r.jumbfParts) {
    const parsed = parseC2paStore(part);
    if (parsed.found) { c2pa = parsed; break; }
    if (!c2pa.found) c2pa = parsed;
  }
  const signals = scanSignals(r.texts);
  if (r.textChunks) {
    if (r.textChunks.prompt || r.textChunks.workflow) { if (signals.indexOf('comfyui') === -1) signals.push('comfyui'); }
    if (r.textChunks.parameters && signals.indexOf('stable diffusion') === -1) signals.push('stable diffusion');
  }
  let verdict;
  if (c2pa.found) verdict = 'marked';
  else if (signals.length) verdict = 'partial';
  else verdict = 'none';
  return {
    ok: true, format: r.format, verdict, c2pa,
    signals,
    software: r.meta.software || null,
    description: r.meta.description || null,
    textChunks: r.textChunks || {}
  };
}

const api = { checkFile, parseC2paStore, cborDecode };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
global.MarkCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
