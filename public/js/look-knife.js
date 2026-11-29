// Last Ember - graphics style "Palette knife", and the paint toolkit it shares with "Swirling night" (look-swirl.js,
// which must load after this file). Everything is laid on in strokes of oil paint: the ground is painted once, every
// zombie, survivor and build is a small painting made when it is first needed (a flat drawing repainted stroke by
// stroke, then cached), and the dark is a sheet of strokes shown only where the darkness is (masked by the light
// layer every frame; nothing is ever read back from the game canvas). Palette knife = thick upright dabs, each with a
// lit ridge and a shadow side; the night is teal, the fire hot orange.
(function (root) {
  'use strict';
  const R = root.Renderer;
  if (!R) return;
  const GD = root.GD, { CELL, W, H } = GD, FIRE = root.SIM.FIRE, TAU = Math.PI * 2;
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const hash = (a, b) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const noiseOf = (seed) => (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(xi + seed, yi) * (1 - u) + hash(xi + 1 + seed, yi) * u) * (1 - v) + (hash(xi + seed, yi + 1) * (1 - u) + hash(xi + 1 + seed, yi + 1) * u) * v; };
  const hex = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
  const css = (c, k) => { k = k === undefined ? 1 : k; return `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`; };
  const shd = (h, k) => css(hex(h), k);
  const sh2 = (c, k) => { const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c); return m ? css([+m[1], +m[2], +m[3]], k) : shd(c, k); };   // shade an rgb() or #hex colour
  const shape = (t) => (R.SHAPES && (R.SHAPES[t] || R.SHAPES.walker)) || { w: 0.95, l: 0.7, h: 0.5, arm: 1.35 };
  const zlook = (t) => (R.int && R.int.ZLOOK && (R.int.ZLOOK[t] || R.int.ZLOOK.walker)) || { body: '#5d7a4a', shirt: '#3d4a5c', head: '#8fa870', arm: '#7b9560' };
  const N1 = noiseOf(5), N2 = noiseOf(23);
  // the two ways the brush moves: upright with a lean (knife), or along a current that curls round the campfire (swirl)
  const upright = (x, y) => -1.38 + (N1(x / 110, y / 110) - 0.5) * 1.5;
  const flow = (x, y) => { const a = N1(x / 230, y / 230) * TAU * 1.3, dx = x - FIRE.x, dy = y - FIRE.y, d = Math.hypot(dx, dy) || 1; let vx = Math.cos(a), vy = Math.sin(a);
    if (d < 620) { const w = Math.pow(1 - d / 620, 0.8) * 3.2; vx += -dy / d * w; vy += dx / d * w; } return Math.atan2(vy, vx); };
  // one dab of a loaded knife: a flat slab, a lit streak, paint piled where the blade lifted, a shadow under it
  function dab(g, x, y, len, wid, a, c, r) {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = css(c); g.beginPath(); g.moveTo(-len / 2, -wid / 2 + (r() - 0.5) * 2); g.lineTo(len / 2 + (r() - 0.5) * 4, -wid / 2 + (r() - 0.5) * 3); g.lineTo(len / 2 + (r() - 0.5) * 4, wid / 2 + (r() - 0.5) * 3); g.lineTo(-len / 2 + (r() - 0.5) * 4, wid / 2); g.closePath(); g.fill();
    const a0 = g.globalAlpha, hi = `rgb(${Math.min(255, c[0] + 60) | 0},${Math.min(255, c[1] + 55) | 0},${Math.min(255, c[2] + 45) | 0})`, e = Math.max(1.2, wid * 0.18);
    g.globalAlpha = a0 * 0.34; g.strokeStyle = hi; g.lineWidth = Math.max(1, wid * 0.16); g.beginPath(); g.moveTo(-len * 0.42, -wid * 0.3); g.lineTo(len * 0.42, -wid * 0.32); g.stroke();
    g.globalAlpha = a0 * 0.5; g.fillStyle = hi; g.fillRect(len / 2 - e, -wid / 2, e, wid);
    g.globalAlpha = a0 * 0.4; g.strokeStyle = css(c, 0.46); g.lineWidth = Math.max(1, wid * 0.14); g.beginPath(); g.moveTo(-len * 0.45, wid * 0.42); g.lineTo(len * 0.45, wid * 0.42); g.stroke();
    g.restore(); g.globalAlpha = a0;
  }
  // one rope of paint pulled along the current
  function rope(g, x, y, len, wid, af, c) {
    g.strokeStyle = css(c); g.lineWidth = wid; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y);
    let px = x, py = y; for (let k = 0; k < 4; k++) { const a = af(px, py); px += Math.cos(a) * len / 4; py += Math.sin(a) * len / 4; g.lineTo(px, py); } g.stroke();
    if (wid > 3) { const a0 = g.globalAlpha; g.globalAlpha = a0 * 0.22; g.strokeStyle = `rgb(${Math.min(255, c[0] + 70) | 0},${Math.min(255, c[1] + 70) | 0},${Math.min(255, c[2] + 60) | 0})`; g.lineWidth = wid * 0.25; g.stroke(); g.globalAlpha = a0; }
  }
  // flat drawings (2 px per world unit, facing right) that the painter then works over
  const pale = (h, k) => { const c = hex(h), m = (c[0] + c[1] + c[2]) / 3; return css([c[0] * 0.75 + m * 0.25 + 46, c[1] * 0.75 + m * 0.25 + 46, c[2] * 0.75 + m * 0.25 + 40], k); };
  function zombieRef(type, r, dead) {
    const S = shape(type), L0 = zlook(type), L = { body: pale(L0.body, 1), head: pale(L0.head, 1.08), arm: pale(L0.arm, 1), shirt: L0.shirt || L0.body }, half = Math.ceil(r * 2.7), cv = mk(half * 4, half * 4), g = cv.getContext('2d'), k = dead ? 0.55 : 1;
    g.translate(half * 2, half * 2); g.scale(2, 2); g.lineCap = 'round';
    if (S.seg) {
      g.fillStyle = sh2(L.body, k); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.fillStyle = shd(L.shirt || L.body, k * 0.8); g.beginPath(); g.arc(-r * 0.15, 0, r * 0.62, 0, TAU); g.fill();
      g.fillStyle = sh2(L.head, k * 1.15); g.beginPath(); g.ellipse(r * 0.2, 0, r * 0.3, r * 0.75, 0, 0, TAU); g.fill();
      if (S.head) { g.fillStyle = shd('#e8dcc0', k); for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(r * 0.6, sd * r * 0.25); g.lineTo(r * 1.5, sd * r * 0.5); g.lineTo(r * 0.75, sd * r * 0.75); g.fill(); } }
      return { cv, half };
    }
    if (S.mark === 'wings') { g.fillStyle = shd('#cfd8e6', k); for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(-r * 0.1, sd * r * 1.2, r * 0.7, r * 0.5, sd * 0.5, 0, TAU); g.fill(); } }
    if (S.arm && !dead) for (const sd of [-1, 1]) {
      g.strokeStyle = sh2(L.arm, k); g.lineWidth = r * (S.armW || 0.3) * 1.1; g.beginPath(); g.moveTo(r * 0.1, sd * r * S.w * 0.72); g.lineTo(r * S.arm * 0.8, sd * r * 0.5); g.stroke();
      g.fillStyle = sh2(L.arm, k * 0.5); g.beginPath(); g.arc(r * S.arm * 0.84, sd * r * 0.5, r * (S.armW || 0.3) * 0.6, 0, TAU); g.fill();
    }
    g.fillStyle = sh2(L.body, k); g.beginPath(); g.ellipse(0, 0, r * S.l, r * S.w, 0, 0, TAU); g.fill();
    g.fillStyle = shd(L.shirt, k); g.beginPath(); g.ellipse(-r * 0.12, 0, r * S.l * 0.78, r * S.w * 0.8, 0, 0, TAU); g.fill();
    g.fillStyle = shd(L.shirt, k * 0.55); g.beginPath(); g.ellipse(-r * 0.3, r * S.w * 0.3, r * S.l * 0.4, r * S.w * 0.3, 0.4, 0, TAU); g.fill();
    if (S.mark === 'plates') { g.fillStyle = shd('#a9b4c0', k); for (const sd of [-1, 1]) g.fillRect(-r * 0.45, sd * r * S.w * 0.55 - r * 0.16, r * 0.8, r * 0.32); }
    if (S.mark === 'horns' || S.mark === 'spikes') { g.fillStyle = shd('#e8dcc0', k); for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-r * S.l * 0.6, i * r * 0.3 - r * 0.1); g.lineTo(-r * S.l * 1.25, i * r * 0.34); g.lineTo(-r * S.l * 0.6, i * r * 0.3 + r * 0.1); g.fill(); } }
    if (S.mark === 'belly' || S.mark === 'eggs') { g.fillStyle = sh2(L.head, k * 1.1); g.beginPath(); g.arc(-r * 0.2, 0, r * S.w * 0.5, 0, TAU); g.fill(); if (S.mark === 'eggs') { g.fillStyle = shd('#e8e0b8', k); for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-r * 0.75 + (i % 2) * r * 0.25, (i - 1.5) * r * 0.36, r * 0.17, 0, TAU); g.fill(); } } }
    if (S.mark === 'robe') { g.fillStyle = shd('#2a2238', k); g.beginPath(); g.ellipse(-r * 0.25, 0, r * S.l * 1.05, r * S.w * 1.05, 0, 1.2, TAU - 1.2); g.fill(); }
    if (dead) { g.fillStyle = sh2(L.arm, k); g.beginPath(); g.ellipse(-r * 0.2, r * S.w, r * 0.6, r * 0.2, 0.5, 0, TAU); g.ellipse(r * 0.3, -r * S.w, r * 0.6, r * 0.2, -0.4, 0, TAU); g.fill(); }
    g.fillStyle = sh2(L.head, k); g.beginPath(); g.arc(r * 0.36, 0, r * S.h, 0, TAU); g.fill();
    g.fillStyle = sh2(L.head, k * 0.45); g.beginPath(); g.arc(r * 0.36 + r * S.h * 0.45, 0, r * S.h * 0.38, 0, TAU); g.fill();
    if (S.mark === 'horns') { g.fillStyle = shd('#e8dcc0', k); for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(r * 0.3, sd * r * S.h * 0.7); g.lineTo(r * 1.15, sd * r * S.h * 1.3); g.lineTo(r * 0.55, sd * r * S.h * 1.05); g.fill(); } }
    return { cv, half };
  }
  function playerRef(color) {
    const half = 22, cv = mk(half * 4, half * 4), g = cv.getContext('2d'); g.translate(half * 2, half * 2); g.scale(2, 2); g.lineCap = 'round';
    g.fillStyle = '#2a211a'; g.beginPath(); g.ellipse(-5, -7, 6, 4, 0, 0, TAU); g.ellipse(-3, 8, 6, 4, 0, 0, TAU); g.fill();
    g.strokeStyle = shd(color, 0.68); g.lineWidth = 6.5; g.beginPath(); g.moveTo(0, -11); g.lineTo(14, -4); g.moveTo(0, 11); g.lineTo(18, 3); g.stroke();
    g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, 9.5, 15, 0, 0, TAU); g.fill(); g.fillStyle = shd(color, 0.7); g.beginPath(); g.ellipse(-3.5, 0, 5, 12, 0, 0, TAU); g.fill();
    g.fillStyle = shd(color, 1.3); g.beginPath(); g.ellipse(2, -9, 4, 3, 0, 0, TAU); g.fill();
    g.fillStyle = '#ecbc90'; g.beginPath(); g.arc(3, 0, 7.6, 0, TAU); g.fill(); g.fillStyle = '#3a2416'; g.beginPath(); g.arc(1.4, 0, 7.6, 1.2, TAU - 1.2); g.fill();
    return { cv, half };
  }

  // a look made of paint. cfg: id, kind ('knife' | 'swirl'), palettes and the look fields render.js reads
  function make(cfg) {
    const knife = cfg.kind === 'knife', af = knife ? upright : flow, ZS = {}, PS = {};
    // s = stroke weight in px; tight = on a figure (short strokes that stay on it)
    const put = (g, x, y, s, c, r, f, tight) => { if (knife) dab(g, x, y, s * (2.4 + r() * 1.0), s * (0.85 + r() * 0.3), f(x, y), c, r); else rope(g, x, y, s * (tight ? 3 + r() * 1.6 : 5.5 + r() * 3), s * (tight ? 0.62 : 1), f, c); };
    function repaint(src, seed, s) {
      const w = src.width, h = src.height, t = mk(w, h), tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(src, 0, 0);
      const px = tg.getImageData(0, 0, w, h).data, out = mk(w, h), g = out.getContext('2d'), r = rng(seed), cx = w / 2, cy = h / 2;
      const f = knife ? (x, y) => -1.3 + (hash((x / 10) | 0, (y / 10) | 0) - 0.5) * 2.4 : (x, y) => Math.atan2(y - cy, x - cx) + 1.57 + (hash((x / 8) | 0, (y / 8) | 0) - 0.5) * 0.9;
      g.shadowColor = cfg.contour; g.shadowBlur = 0;                 // a dark contour first, so a figure never melts into the ground
      for (const o of [[-3, 0], [3, 0], [0, -3], [0, 3]]) { g.shadowOffsetX = o[0]; g.shadowOffsetY = o[1]; g.drawImage(src, 0, 0); }
      g.shadowColor = 'rgba(0,0,0,0)'; g.shadowOffsetX = g.shadowOffsetY = 0; g.drawImage(src, 0, 0);
      const pass = (n, ss, edge) => { for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, q = ((y | 0) * w + (x | 0)) * 4; if (px[q + 3] < edge) continue; const k = 0.84 + r() * 0.32; put(g, x, y, ss, [px[q] * k, px[q + 1] * k, px[q + 2] * k], r, f, true); } };
      pass(Math.round(w * h / (s * s) * 0.45), s, 235); pass(Math.round(w * h / (s * s) * 1.3), s * 0.6, 245);
      if (!knife) for (let i = 0, n = w * h / 5; i < n; i++) { const x = r() * w, y = r() * h, q = ((y | 0) * w + (x | 0)) * 4; if (px[q + 3] < 220) continue; g.fillStyle = `rgb(${px[q]},${px[q + 1]},${px[q + 2]})`; g.fillRect((x / 3 | 0) * 3, (y / 3 | 0) * 3, 3, 3); }   // crisp little squares: the pixel-fine finish
      return out;
    }
    const zsprite = (type, r, dead) => { const key = type + (dead ? ':d' : ''); if (!ZS[key]) { const f = zombieRef(type, r, dead); ZS[key] = { cv: repaint(f.cv, 11 + key.length * 7 + (r | 0), Math.max(4.6, Math.min(12, r * 0.42))), half: f.half }; } return ZS[key]; };
    const psprite = (color) => { if (!PS[color]) { const f = playerRef(color); PS[color] = { cv: repaint(f.cv, 5 + color.length, 5), half: f.half }; } return PS[color]; };
    const marks = (c, x, y, r, col, t, n) => { const rr = rng(((x | 0) * 31 + (t * 6 | 0)) | 0); for (let i = 0; i < n; i++) { const a = i / n * TAU + t; c.globalAlpha = 0.9; put(c, x + Math.cos(a) * r, y + Math.sin(a) * r, 3.2, col, rr, () => a + 1.57, true); } c.globalAlpha = 1; };
    const look = {
      dark: cfg.dark, darkK: cfg.darkK, eye: cfg.eye, corpse: cfg.corpse, blood: cfg.blood, bile: cfg.bile, hudFont: cfg.hudFont, titleFont: cfg.titleFont,
      ground(R_, g) {
        const r = rng(7), q = 4, ref = mk(W / q, H / q), rg = ref.getContext('2d', { willReadFrequently: true }), G = cfg.ground;
        rg.fillStyle = G[0]; rg.fillRect(0, 0, W / q, H / q);
        for (let i = 0; i < 900; i++) { rg.globalAlpha = 0.3 + r() * 0.4; rg.fillStyle = G[(r() * G.length) | 0]; rg.beginPath(); rg.ellipse(r() * W / q, r() * H / q, 8 + r() * 30, 4 + r() * 14, r() * 3, 0, TAU); rg.fill(); }
        for (let i = 0; i < 60; i++) { const a = r() * TAU, d = 170 * Math.sqrt(r()) * r(); rg.globalAlpha = 0.55; rg.fillStyle = cfg.dirt[(r() * cfg.dirt.length) | 0]; rg.beginPath(); rg.ellipse((FIRE.x + Math.cos(a) * d) / q, (FIRE.y + Math.sin(a) * d) / q, 5 + r() * 9, 3 + r() * 6, r() * 3, 0, TAU); rg.fill(); }
        for (let i = 0; i < 260; i++) { rg.globalAlpha = 0.8; rg.fillStyle = cfg.fleck[(r() * cfg.fleck.length) | 0]; rg.fillRect(r() * W / q, r() * H / q, 1.2, 1.2); }
        const px = rg.getImageData(0, 0, W / q, H / q).data, rw = W / q;
        g.fillStyle = G[0]; g.fillRect(0, 0, W, H);
        for (const [n, s, j] of cfg.groundLayers) for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, o = (((y / q) | 0) * rw + ((x / q) | 0)) * 4, k = 1 - j + r() * j * 2; put(g, x, y, s, [px[o] * k, px[o + 1] * k, px[o + 2] * k], r, af); }
      },
      // the dark is made of strokes too: a sheet of them, shown only where the darkness lies
      top(R_) {
        const w = W / 2, h = H / 2, cv = mk(w, h), n = knife ? 1 : 4, half = (x, y) => af(x * 2, y * 2); R_.paintSheets = [];
        for (let k = 0; k < n; k++) {
          const sh = mk(w, h), g = sh.getContext('2d'), r = rng(101);          // same strokes in every sheet, each a little further along the current
          for (const [cnt, s, cols, alpha, pick] of cfg.nightLayers) { g.globalAlpha = alpha; for (let i = 0; i < cnt; i++) { let x = r() * w, y = r() * h; const c = cols[(r() * cols.length) | 0], j = 0.85 + r() * 0.3;
            if (pick && N2(x / 70, y / 70) < pick) continue;
            if (k) { const a = half(x, y), d = s * 7 * k / n;   /* n even steps make one stroke length, so the last sheet leads back into the first */ x += Math.cos(a) * d; y += Math.sin(a) * d; }
            put(g, x, y, s, [c[0] * j, c[1] * j, c[2] * j], r, half); } }
          R_.paintSheets.push(sh);
        }
        return cv;
      },
      over(R_, c, sim) {
        // light is paint too: every lamp, torch, fire and flashlight beam warms and brightens what it falls on, so a
        // lit patch is plainly brighter than the painted dark round it (the darkness alone only uncovers the ground)
        if (R_.dark > 0.02) {
          const k = Math.min(1, R_.dark * 1.3), gl = (x, y, rad, col, a) => { const q = c.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(0.5, `rgba(${col},${a * 0.55})`); q.addColorStop(1, `rgba(${col},0)`); c.fillStyle = q; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); };
          c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1;
          gl(FIRE.x, FIRE.y, 370, cfg.warm, 0.34 * k);
          for (const s of sim.structs) {
            if (s.dead) continue;
            if (s.id === 'lamp') gl(s.x, s.y, GD.STRUCTS.lamp.light, cfg.beam, 0.3 * k);
            else if (s.id === 'torch' || s.id === 'camp') gl(s.x, s.y, GD.STRUCTS[s.id].glow, cfg.warm, 0.3 * k);
            else if (s.id === 'medic') gl(s.x, s.y, 100, cfg.beam, 0.16 * k);
          }
          for (const p of sim.players) {
            if (p.away) continue;
            gl(p.x, p.y, p.down ? 70 : 120, cfg.beam, 0.14 * k);
            if (!p.down) { c.save(); c.beginPath(); c.moveTo(p.x, p.y); c.arc(p.x, p.y, 640, p.aim - 0.42, p.aim + 0.42); c.closePath(); c.clip(); gl(p.x, p.y, 640, cfg.beam, 0.34 * k); c.restore(); }
          }
          for (const f of R_.flashes || []) gl(f.x, f.y, f.r, cfg.warm, 0.3 * (f.life / f.max));
          c.globalCompositeOperation = 'source-over';
        }
        const t = R_.lkTop, S = R_.paintSheets; if (!t || !S || !R_.light) return;
        const g = t.getContext('2d'), on = R_.dark > 0.02;
        if (on && R_.paintLit && ((R_.paintN = (R_.paintN | 0) + 1) & 1)) return;      // every other frame is plenty for a sheet of night
        if (!on) { if (R_.paintLit) { g.clearRect(0, 0, t.width, t.height); R_.paintLit = false; } return; }
        R_.paintLit = true;
        // the sheets melt into one another (a slow, even cross-fade) instead of flipping: a drift, not a flicker
        const A = Math.min(1, R_.dark * 1.4), ph = R_.time / 1.6, i = Math.floor(ph) % S.length, f = S.length > 1 ? ph - Math.floor(ph) : 0;
        g.globalCompositeOperation = 'copy'; g.globalAlpha = A * (1 - f); g.drawImage(S[i], 0, 0);
        if (f > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = A * f; g.drawImage(S[(i + 1) % S.length], 0, 0); }
        g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(R_.light, 0, 0, t.width, t.height); g.globalCompositeOperation = 'source-over';
      },
      sprite(R_, id) {
        if (!GD.STRUCTS[id]) return null;
        const keep = R_.lk; let base = null;
        try { R_.lk = null; delete R_.sprites[id]; base = R_.sprite(id); } catch (e) { base = null; }
        R_.lk = keep; delete R_.sprites[id];
        if (!base) return null;
        const src = mk(CELL * 2, CELL * 2); src.getContext('2d').drawImage(base, 0, 0, CELL * 2, CELL * 2);
        return repaint(src, 3 + id.length * 13 + id.charCodeAt(0), 5.2);
      },
      zombie(R_, c, z) {
        if (z.burrowed) { R_.drawBurrow(c, z); return; }
        const sp = zsprite(z.type, z.r), za = z.vis === undefined ? 1 : z.vis, air = z.air || 0, r = z.r, k = (1 + air * 0.3) / 2;
        c.save(); c.translate(z.x, z.y); c.globalAlpha = za * 0.32; c.fillStyle = '#000'; c.beginPath(); c.ellipse(3, 5 + air * 14, r * 1.05, r * 0.85, 0, 0, TAU); c.fill();
        c.translate(0, -air * 16); c.rotate((z.ang || 0) + Math.sin(z.wob || 0) * 0.08); c.globalAlpha = za;
        const lx = Math.max(0, z.lunge || 0) * r * 0.35, d = sp.half * 4 * k;
        c.drawImage(sp.cv, -d / 2 + lx, -d / 2, d, d);
        if (z.hitT > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = za * 0.6; c.drawImage(sp.cv, -d / 2 + lx, -d / 2, d, d); c.globalCompositeOperation = 'source-over'; }
        c.restore(); c.globalAlpha = 1;
        if (z.burn > 0) marks(c, z.x, z.y, r * 0.7, [255, 150, 40], R_.time * 3, 5);
        if (z.rage > 0) marks(c, z.x, z.y, r * 1.35, [220, 40, 30], R_.time, 7);
        if (z.chill > 0) marks(c, z.x, z.y, r * 1.3, [150, 210, 240], 0.4, 6);
        if (z.champ) marks(c, z.x, z.y, r * 1.5, [235, 180, 40], -R_.time * 0.6, 8);
        if (z.raised) marks(c, z.x, z.y, r * 1.3, [150, 110, 210], 1.1, 6);
      },
      player(R_, c, p) {
        const sp = psprite(p.color), G = (R.int && R.int.GUNLOOK && (R.int.GUNLOOK[p.cur] || R.int.GUNLOOK.pistol)) || { len: 16, w: 5, c: '#2b2e35' };
        c.save(); c.translate(p.x, p.y); c.globalAlpha = 0.35; c.fillStyle = '#000'; c.beginPath(); c.ellipse(3, 5, 16, 13, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
        if (p.down) { c.rotate(1.1); c.globalAlpha = 0.8; c.drawImage(sp.cv, -sp.half, -sp.half, sp.half * 2, sp.half * 2); c.restore(); c.globalAlpha = 1; marks(c, p.x, p.y, 15, cfg.bloodRGB, 0.7, 7); return; }
        c.rotate(p.aim); const kick = p.flash > 0 ? -3 : 0, bob = p.moving ? Math.sin(p.walk) * 1.2 : 0;
        c.fillStyle = G.c || '#22252b'; c.fillRect(11 + kick, -(G.w || 5) / 2 + 0.5, G.len + 5, G.w || 5);
        c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(11 + kick, -(G.w || 5) / 2 + 0.5, G.len + 5, 1.3);
        c.drawImage(sp.cv, -sp.half + bob * 0.4, -sp.half, sp.half * 2, sp.half * 2);
        if (p.hurtT > 0.2) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.6; c.drawImage(sp.cv, -sp.half, -sp.half, sp.half * 2, sp.half * 2); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; }
        c.restore();
        if (p.flash > 0) { const x = p.x + Math.cos(p.aim) * (G.len + 20), y = p.y + Math.sin(p.aim) * (G.len + 20), rr = rng((R_.time * 30) | 0); for (let i = 0; i < 3; i++) put(c, x + (rr() - 0.5) * 6, y + (rr() - 0.5) * 6, 3.4, [255, 225 - i * 30, 130 - i * 30], rr, () => p.aim + (rr() - 0.5), true); }
      },
      // the fire is laid on fresh several times a second
      flames(R_, c, fireS) {
        if (fireS <= 0) return;
        const op = c.globalCompositeOperation, rr = rng(((R_.time * 9) | 0) * 13 + 1); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.95;
        for (let i = 0; i < 30; i++) { const a = rr() * TAU, d = Math.sqrt(rr()) * 25 * fireS, x = FIRE.x + Math.cos(a) * d, y = FIRE.y + Math.sin(a) * d - 3, k = d / (25 * fireS);
          const col = k < 0.35 ? [255, 244, 190] : k < 0.65 ? [255, 180 + rr() * 30, 60] : [228 + rr() * 20, 90 + rr() * 40, 24];
          put(c, x, y, knife ? 5.6 : 5, col, rr, knife ? () => -1.5 + (rr() - 0.5) * 0.7 : () => Math.atan2(y - FIRE.y, x - FIRE.x) + 1.57 + R_.time * 0.2, true); }
        c.globalAlpha = 1; c.globalCompositeOperation = op;
      },
      // blood is paint as well: slabs of red knifed on, or red ropes thrown along the hit
      splat(R_, d, x, y, r, bile, alpha, ang) {
        const cols = bile ? cfg.bileRGB2 : cfg.bloodRGB2, rr = rng(((x * 13 + y * 7) | 0) + (r | 0)), n = Math.max(2, Math.min(26, Math.round(r * r / 55))), s = Math.max(2.6, Math.min(7, r * 0.2));
        d.globalAlpha = Math.min(1, (alpha === undefined ? 0.8 : alpha) + 0.15);
        for (let i = 0; i < n; i++) { const a = rr() * TAU, q = Math.sqrt(rr()) * r * 0.8, dir = ang === undefined ? a : ang + (rr() - 0.5) * 1.1;
          put(d, x + Math.cos(a) * q, y + Math.sin(a) * q, s * (0.7 + rr() * 0.6), cols[(rr() * cols.length) | 0], rr, () => dir + (knife ? 0 : (rr() - 0.5) * 0.8), !knife); }
        d.globalAlpha = 1;
      },
      fleck(R_, c, p, bile) { const col = bile ? cfg.bileRGB2[0] : cfg.bloodRGB2[0], t = p.life * 9 + p.size; c.save(); c.translate(p.x, p.y); c.rotate(t); c.fillStyle = css(col); c.fillRect(-3 - p.size, -1.4, 6 + p.size * 2, 2.8); c.fillStyle = css(col, 1.5); c.fillRect(-3 - p.size, -1.4, 6 + p.size * 2, 0.9); c.restore(); },
      body(R_, d, e, r, torn) {
        const sp = zsprite(e.ztype || 'walker', r, true), s = sp.half * 2; d.globalAlpha = 0.95;
        if (torn) { d.drawImage(sp.cv, 0, 0, sp.cv.width / 2, sp.cv.height, -s / 2 - r * 0.5, -s / 2 + r * 0.2, s / 2, s); d.drawImage(sp.cv, sp.cv.width / 2, 0, sp.cv.width / 2, sp.cv.height, r * 0.5, -s / 2 - r * 0.2, s / 2, s); }
        else d.drawImage(sp.cv, -s / 2, -s / 2, s, s);
        d.globalAlpha = 1;
      },
    };
    R.LOOKS = R.LOOKS || {}; R.LOOKS[cfg.id] = look; return look;
  }
  R.PAINT = { make, hex };
  const TEAL = [[30, 56, 60], [40, 70, 64], [24, 44, 54], [50, 78, 66], [34, 50, 74], [58, 66, 50], [22, 36, 40], [46, 60, 78]];
  make({ id: 'knife', kind: 'knife', warm: '255,150,60', beam: '255,226,170', contour: 'rgba(10,18,20,0.95)', dark: '8,20,24', darkK: 1.05, eye: '#ffd24a', corpse: '#3a3a30',
    blood: ['#8a1c18', '#6b120f', '#a82a1e', '#7a1612', '#5c0e0c', '#96221a'], bile: ['#6f7a1e', '#586216', '#7d8826', '#4c5412'],
    bloodRGB: [150, 30, 24], bloodRGB2: [[138, 28, 24], [107, 18, 15], [168, 42, 30], [92, 14, 12]], bileRGB2: [[111, 122, 30], [88, 98, 22], [125, 136, 38]],
    hudFont: 'Georgia, "Times New Roman", serif', titleFont: '700 PXpx Georgia, "Times New Roman", serif',
    ground: ['#44604e', '#4f6b52', '#3a5444', '#5b735a', '#33493f', '#667b5c', '#3f5560'], dirt: ['#8a6a44', '#a07a4c', '#6e543a'], fleck: ['#8aa06a', '#b0a070', '#6c8c7c'],
    groundLayers: [[5200, 24, 0.2], [17000, 13, 0.17], [30000, 7, 0.14]],
    nightLayers: [[1500, 13, TEAL, 0.7], [4200, 7.5, TEAL, 0.62], [2600, 4, TEAL, 0.45]] });
})(window);
