/* BlockCraft — item icon renderer (fun7e, 2026-12-29).
   ONE icon source: every surface (craft list, bag, quick bar, chest,
   trader sheet, trade/duel window) draws an item's icon from the
   single descriptor in logic.js — L.itemIcon(id), built on
   L.itemForm(id) — so the icon is the item's own FORM in its own
   MATERIAL, identical everywhere, and consistent with the hand
   viewmodel and the ground pickup (which use the same itemForm).
   The atlas-canvas builder also lives here (moved verbatim from
   game.js makeAtlas) so the icon contact sheet (icon-sheet.html)
   renders with the exact code the game runs. Browser canvas only;
   logic.js stays pure. UMD like logic.js so tests can load it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BCIcons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const L = (typeof self !== 'undefined' && self.BCLogic) ||
            (typeof module === 'object' && module.exports ? require('./logic.js') : null);
  const TILE = 32, ATLAS_COLS = 8;

  // ---- procedural texture atlas (canvas part of the old makeAtlas,
  // ---- moved verbatim; game.js wraps the canvas in a THREE texture)
function buildAtlasCanvas() {
  const c = document.createElement('canvas');
  c.width = ATLAS_COLS * TILE; c.height = 4 * TILE;
  const g = c.getContext('2d');
  const rng = L.mulberry32(12345);
  function tile(i, base, speck, fn) {
    const x = (i % ATLAS_COLS) * TILE, y = Math.floor(i / ATLAS_COLS) * TILE;
    g.fillStyle = base; g.fillRect(x, y, TILE, TILE);
    for (let k = 0; k < 90; k++) {
      g.fillStyle = speck[Math.floor(rng() * speck.length)];
      g.fillRect(x + Math.floor(rng() * 8) * 4, y + Math.floor(rng() * 8) * 4, 4, 4);
    }
    if (fn) fn(x, y);
  }
  const dirt = ['#8a5a33', '#79502c', '#96653c', '#6e4726'];
  tile(0, '#7a5230', dirt, (x, y) => { g.fillStyle = '#58a83c'; g.fillRect(x, y, TILE, 9);
    for (let k = 0; k < 16; k++) { g.fillStyle = ['#4c9634', '#66bb46'][k % 2]; g.fillRect(x + Math.floor(rng() * 8) * 4, y + 9, 4, 4); } });
  tile(1, '#58a83c', ['#4c9634', '#66bb46', '#71c24e', '#3f852c']);
  tile(2, '#7a5230', dirt);
  tile(3, '#7d7d7d', ['#6f6f6f', '#8c8c8c', '#666', '#999'], (x, y) => { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + 15, TILE, 2); g.fillRect(x + 15, y, 2, 15); g.fillRect(x + 7, y + 17, 2, 15); });
  tile(4, '#e3d59b', ['#d9c98a', '#efe3ae', '#cfbc78']);
  tile(5, '#6b4a2a', ['#5d3f23', '#7a5633'], (x, y) => { g.fillStyle = 'rgba(0,0,0,.25)'; [4, 12, 20, 28].forEach(dx => g.fillRect(x + dx, y, 2, TILE)); });
  tile(6, '#a9834f', ['#97743f', '#bb9459'], (x, y) => { g.strokeStyle = '#7a5c33'; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, 22, 22); g.strokeRect(x + 11, y + 11, 10, 10); });
  tile(7, '#3d7a2a', ['#2f6120', '#4c8f36', '#356f24', '#57a03e']);
  tile(8, '#b08a4e', ['#a07a42', '#c09a5c'], (x, y) => { g.fillStyle = 'rgba(0,0,0,.22)'; [7, 15, 23].forEach(dy => g.fillRect(x, y + dy, TILE, 2)); });
  tile(9, '#cfeef5', ['#ffffff'], (x, y) => { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.strokeRect(x + 1, y + 1, 30, 30);
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 6, y + 24); g.lineTo(x + 16, y + 8); g.stroke(); });
  tile(10, '#9a4a3a', ['#8c4032', '#a85544'], (x, y) => { g.fillStyle = '#d8cfc4'; [7, 15, 23].forEach(dy => g.fillRect(x, y + dy, TILE, 2));
    [15].forEach(dx => g.fillRect(x + dx, y, 2, 8)); [7, 23].forEach(dx => g.fillRect(x + dx, y + 8, 2, 8));
    [15].forEach(dx => g.fillRect(x + dx, y + 16, 2, 8)); [7, 23].forEach(dx => g.fillRect(x + dx, y + 24, 2, 8)); });
  function ore(i, color) { tile(i, '#7d7d7d', ['#6f6f6f', '#8c8c8c', '#666'], (x, y) => {
    g.fillStyle = color;
    [[6, 8], [20, 5], [13, 18], [24, 22], [5, 24]].forEach(p => { g.fillRect(x + p[0], y + p[1], 6, 5); g.fillRect(x + p[0] + 1, y + p[1] - 2, 4, 9); });
  }); }
  ore(11, '#2b2b2b'); ore(12, '#d8b28a'); ore(13, '#ffd93b'); ore(14, '#5ff2e0');
  tile(15, '#ffe082', ['#fff3b0', '#ffd54f', '#ffffff']);
  tile(16, '#e040fb', ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#b388ff']);
  tile(17, '#e64a19', ['#d84315', '#f4511e'], (x, y) => { g.fillStyle = '#fff'; g.fillRect(x, y + 10, TILE, 12);
    g.fillStyle = '#212121'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('BOOM', x + 16, y + 19); });
  tile(18, '#1e6fd9', ['#1a63c4', '#2a7fe8', '#155cb8'], (x, y) => {   // water-fix-v1: bright waves
    g.fillStyle = 'rgba(190,230,255,.85)';
    [[2,6,10],[16,12,12],[6,20,9],[20,26,10],[12,2,8]].forEach(w => g.fillRect(x + w[0], y + w[1], w[2], 2));
    g.fillStyle = 'rgba(255,255,255,.5)';
    [[8,15,6],[24,5,5],[3,28,7]].forEach(w => g.fillRect(x + w[0], y + w[1], w[2], 2)); });
  tile(19, '#3a3a3a', ['#2c2c2c', '#4a4a4a', '#222']);
  tile(20, '#f4f8fb', ['#e6eef5', '#ffffff', '#dbe7f0']);
  tile(21, '#7e57c2', ['#9575cd', '#b39ddb', '#d1c4e9', '#5e35b1']);
  tile(22, '#f48fb1', ['#f8bbd0', '#ec7ba4', '#fce4ec', '#f06292']);
  tile(23, '#ef6c00', ['#f57c00', '#e65100', '#ffb74d', '#d84315']);
  tile(24, '#58a83c', ['#4c9634', '#66bb46'], (x, y) => {
    const cols = ['#ff5252', '#ffd740', '#e040fb', '#ffffff', '#ff9800'];
    [[5, 6], [15, 12], [24, 5], [9, 21], [21, 23], [27, 15]].forEach((p, i) => {
      g.fillStyle = cols[i % cols.length];
      g.fillRect(x + p[0], y + p[1], 5, 5); g.fillStyle = '#fff59d';
      g.fillRect(x + p[0] + 2, y + p[1] + 2, 2, 2);
    });
  });
  tile(25, '#8d5a1e', ['#7a4c16', '#a06a26'], (x, y) => {
    g.fillStyle = '#5d3a0e'; g.fillRect(x, y + 9, TILE, 4);
    g.fillStyle = '#ffd740'; g.fillRect(x + 12, y + 8, 8, 10);
    g.fillStyle = '#b8860b'; g.fillRect(x + 14, y + 12, 4, 4);
    g.strokeStyle = '#ffd740'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, 30, 30);
  });
  tile(26, '#2e7d32', ['#256b2a', '#388e3c'], (x, y) => {
    g.fillStyle = 'rgba(255,255,255,.35)';
    [[7, 5], [18, 11], [11, 20], [24, 25], [5, 27]].forEach(p => g.fillRect(x + p[0], y + p[1], 2, 3));
    g.fillStyle = '#ff80ab'; g.fillRect(x + 13, y + 1, 6, 5);
  });
  tile(27, '#d9c08a', ['#cbb276', '#e6cf9c'], (x, y) => {
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, y + 10, TILE, 2); g.fillRect(x, y + 21, TILE, 2);
  });
  tile(28, '#e64a19', ['#f4511e', '#ff7043', '#ffd54f', '#bf360c'], (x, y) => {
    g.fillStyle = '#ffecb3';
    [[4, 7], [18, 13], [9, 22], [24, 26]].forEach(p => g.fillRect(x + p[0], y + p[1], 7, 3));
  });
  tile(29, '#3a2c1c', ['#2e2114', '#46351f'], (x, y) => {
    g.fillStyle = '#8a5a33'; g.fillRect(x + 14, y + 13, 4, 17);
    g.fillStyle = '#ff9800'; g.fillRect(x + 11, y + 5, 10, 9);
    g.fillStyle = '#ffd54f'; g.fillRect(x + 13, y + 3, 6, 9);
    g.fillStyle = '#fff8e1'; g.fillRect(x + 15, y + 5, 3, 5);
  });
  tile(30, '#6e6e6e', ['#5f5f5f', '#7d7d7d'], (x, y) => {
    g.fillStyle = 'rgba(0,0,0,.35)';
    [10, 21].forEach(dy => g.fillRect(x, y + dy, TILE, 2));
    [16].forEach(dx => g.fillRect(x + dx, y, 2, 11));
    [5, 26].forEach(dx => g.fillRect(x + dx, y + 11, 2, 11));
    [16].forEach(dx => g.fillRect(x + dx, y + 22, 2, 10));
  });
  tile(31, '#8a5a33', ['#79502c', '#96653c'], (x, y) => {
    const cols = ['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#6a1b9a', '#00838f'];
    [3, 17].forEach(rowY => { let bx = x + 3;
      while (bx < x + 26) { const w = 3 + Math.floor(rng() * 3);
        g.fillStyle = cols[Math.floor(rng() * cols.length)];
        g.fillRect(bx, y + rowY, w, 11); bx += w + 1; } });
    g.fillStyle = '#5d3a0e'; g.fillRect(x, y + 14, TILE, 3); g.fillRect(x, y + 29, TILE, 3);
  });
  return c;
}
  // ---- isometric icon drawing from the L.itemIcon descriptor ------
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function drawIcon(ctx, id, atlasCanvas, size) {
    if (!L || !ctx) return false;
    const d = L.itemIcon(id);
    if (!d) return false;
    /* fun7f: fit the projection to THIS item's own bounding box.
       Before, every icon was scaled to the unit cube and centred, so
       a half-height slab rendered small and mid-frame and the stair
       step shrank into the texture — at hotbar size both read as a
       plain cube (Mark's 2026-12-29 00:43 photo). Now each shape
       fills the frame: the slab is unmistakably wide-and-flat, the
       stair step and the flower fill their cell. */
    const raw = (x, y, z) => [(x - z) * 0.866, (x + z) * 0.5 - y];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const bx of d.boxes) {
      const b = bx.b;
      for (const px of [b[0], b[3]]) for (const py of [b[1], b[4]]) for (const pz of [b[2], b[5]]) {
        const r = raw(px, py, pz);
        if (r[0] < minX) minX = r[0]; if (r[0] > maxX) maxX = r[0];
        if (r[1] < minY) minY = r[1]; if (r[1] > maxY) maxY = r[1];
      }
    }
    const bw = Math.max(0.05, maxX - minX), bh = Math.max(0.05, maxY - minY);
    const k = Math.min(size * 0.94 / bw, size * 0.94 / bh);
    const cx = size / 2 - (minX + maxX) / 2 * k, cy = size / 2 - (minY + maxY) / 2 * k;
    const P = (x, y, z) => { const r = raw(x, y, z); return [cx + r[0] * k, cy + r[1] * k]; };
    const poly = pts => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    ctx.globalAlpha = d.alpha;
    function face(pts, bx, shadeF) {
      if (bx.tile != null && atlasCanvas) {
        poly(pts); ctx.save(); ctx.clip();
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        ctx.drawImage(atlasCanvas, (bx.tile % ATLAS_COLS) * TILE, Math.floor(bx.tile / ATLAS_COLS) * TILE,
                      TILE, TILE, x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
        if (bx.tint) {
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = 'rgb(' + Math.round(bx.tint[0] * 255) + ',' + Math.round(bx.tint[1] * 255) + ',' + Math.round(bx.tint[2] * 255) + ')';
          ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          ctx.globalCompositeOperation = 'source-over';
        }
        if (shadeF < 1) { ctx.fillStyle = 'rgba(0,0,0,' + (1 - shadeF).toFixed(3) + ')'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
        ctx.restore();
      } else {
        poly(pts); ctx.fillStyle = shade(bx.color || '#999999', shadeF); ctx.fill();
      }
      poly(pts); ctx.strokeStyle = 'rgba(0,0,0,0.20)'; ctx.lineWidth = Math.max(1, size / 48); ctx.stroke();
    }
    const boxes = d.boxes.slice().sort((a, b) =>
      ((a.b[0] + a.b[3]) / 2 + (a.b[2] + a.b[5]) / 2) - ((b.b[0] + b.b[3]) / 2 + (b.b[2] + b.b[5]) / 2) || a.b[1] - b.b[1]);
    for (const bx of boxes) {
      const [x0, y0, z0, x1, y1, z1] = bx.b;
      face([P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0)], bx, 0.62); // x+ face (right)
      face([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], bx, 0.82); // z+ face (front)
      face([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], bx, 1.0);  // top face
    }
    for (const m of d.marks) {
      const pts = m.poly
        ? m.poly.map(([u, v]) => m.axis === 'z' ? P(u, v, m.at) : P(m.at, v, u))
        : (m.axis === 'z'
          ? [P(m.rect[0], m.rect[1], m.at), P(m.rect[2], m.rect[1], m.at), P(m.rect[2], m.rect[3], m.at), P(m.rect[0], m.rect[3], m.at)]
          : [P(m.at, m.rect[1], m.rect[0]), P(m.at, m.rect[1], m.rect[2]), P(m.at, m.rect[3], m.rect[2]), P(m.at, m.rect[3], m.rect[0])]);
      poly(pts); ctx.globalAlpha = m.alpha; ctx.fillStyle = m.color; ctx.fill();
    }
    ctx.globalAlpha = 1;
    return true;
  }
  const urlCache = new Map();
  function iconURL(id, atlasCanvas) {
    if (urlCache.has(id)) return urlCache.get(id);
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const okDraw = drawIcon(c.getContext('2d'), id, atlasCanvas, 96);
    const u = okDraw ? c.toDataURL() : null;
    urlCache.set(id, u);
    return u;
  }
  return { TILE, ATLAS_COLS, buildAtlasCanvas, drawIcon, iconURL };
});
