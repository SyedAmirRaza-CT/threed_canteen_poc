// High-detail biryani (chicken and veg): ridged speckled stoneware bowl, a mounded rice
// heap textured from the real photo plus ~1500 individual basmati grains, fried onion
// ribbons, a lumpy chicken piece (or peas, paneer and carrot for veg), herbs and whole spices.
// Returns the parts of ONE bowl, base on y = 0, centred. Real size: bowl 18 cm across.
const fs = require('fs');
const path = require('path');
const K = require('./glb_kit.js');
const { PI, Geo, fbm, vnoise, Img, mix, shade } = K;
const U = require('./menu_kit.js');
const { M, rn, merge, lathe, sphere, scale, mv, at } = U;

const TEX = path.join(__dirname, 'menu_textures');
const tex = (n) => { const f = path.join(TEX, n + '.png'); return fs.existsSync(f) ? fs.readFileSync(f) : null; };
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// planar uv with separate sizes, one vertex set per triangle
function planar(g, su, sv) {
  const o = new Geo();
  for (let t = 0; t < g.i.length; t += 3) {
    const v = [0, 1, 2].map((k) => g.i[t + k] * 3).map((q) => [g.p[q], g.p[q + 1], g.p[q + 2]]);
    const base = o.n;
    for (const q of v) { o.p.push(...q); o.uv.push(q[0] / su + 0.5, q[2] / sv + 0.5); }
    o.i.push(base, base + 1, base + 2);
  }
  return o;
}
// spindle (grain) of half length a, radius b, along `axis`, centred on c
const SPINDLE = sphere(1, 3);
function spindle(c, axis, a, b) {
  const ax = norm(axis), up = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(ax, up)), v = cross(ax, u), g = new Geo();
  for (let k = 0; k < SPINDLE.p.length; k += 3) {
    const x = SPINDLE.p[k] * b, y = (SPINDLE.p[k + 1] - 1) * a, z = SPINDLE.p[k + 2] * b;
    g.p.push(c[0] + ax[0] * y + u[0] * x + v[0] * z, c[1] + ax[1] * y + u[1] * x + v[1] * z, c[2] + ax[2] * y + u[2] * x + v[2] * z);
  }
  g.uv = SPINDLE.uv.slice(); g.i = SPINDLE.i.slice();
  return g;
}

// ---------------------------------------------------------------- bowl
const BR = 0.092; // outer radius at the rim
function bowlTexture() {
  const W = 512, H = 256, img = new Img(W, H), CREAM = [0.93, 0.87, 0.74];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ridge = 0.965 + 0.035 * Math.sin((y / H) * PI * 2 * 5), n = fbm(x / 9, y / 9, 301);
    img.set(x, y, shade(mix(CREAM, [0.88, 0.8, 0.66], n * 0.5), ridge), 1);
  }
  for (let i = 0; i < 520; i++) img.ellipse(rn(i, 1) * W, rn(i, 2) * H, 0.7 + rn(i, 3) * 1.4, 0.7 + rn(i, 4) * 1.1, [0.2, 0.14, 0.1], 0.75, 0); // glaze speckles
  return img.png();
}
function bowl() {
  const ridge = (y) => 0.0011 * Math.sin(y * 330);
  const outer = [[0, 0], [0.034, 0], [0.04, 0.0035], [0.043, 0.006]];
  const wall = [[0.052, 0.016], [0.066, 0.03], [0.078, 0.046], [0.086, 0.06], [0.0905, 0.07]];
  for (const [r, y] of wall) outer.push([r + ridge(y), y]);
  const body = lathe([...outer, [BR, 0.0705]], 64);
  const inner = lathe([[BR - 0.0035, 0.0735], [0.0865, 0.0725], [0.082, 0.062], [0.07, 0.04], [0.045, 0.016], [0, 0.011]], 64);
  const rimBand = lathe([[BR - 0.0006, 0.0675], [BR + 0.0006, 0.07], [BR + 0.0006, 0.0745], [BR - 0.0044, 0.0765], [BR - 0.0085, 0.0735], [BR - 0.0085, 0.0735]], 64);
  const UVc = (g, vmin, vmax) => { for (let k = 0; k < g.uv.length; k += 2) g.uv[k + 1] = g.uv[k + 1]; return g; };
  return [
    { name: 'bowl', mat: { color: [1, 1, 1], rough: 0.32, metal: 0, tex: null, key: 'bowl_body', _tex: 'bowl' }, geo: UVc(body), smooth: true },
    { name: 'bowl_in', mat: M(0xefe3c8, 0.3), geo: inner, smooth: true },
    { name: 'rim', mat: M(0x8a3f1b, 0.22), geo: rimBand, smooth: true },
  ];
}

// ---------------------------------------------------------------- rice heap
// profile of the mound from the rim inwards (r, y); the surface normal comes from it
const HEAP = [[0.074, 0.045], [0.077, 0.062], [0.0795, 0.074], [0.077, 0.086], [0.068, 0.096], [0.055, 0.104], [0.038, 0.11], [0.02, 0.114], [0, 0.116]];
function heapAt(phi, s) { // s in [0,1] from the rim to the top
  const f = s * (HEAP.length - 1), i = Math.min(HEAP.length - 2, Math.floor(f)), t = f - i, a = HEAP[i], b = HEAP[i + 1];
  const r = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
  const rd = [Math.sin(phi), 0, Math.cos(phi)], ar = [Math.cos(phi), 0, -Math.sin(phi)];
  const nr = dy / l, ny = -dr / l; // outward normal in the (r, y) plane
  return { p: [rd[0] * r, y, rd[2] * r], n: norm([rd[0] * nr, ny, rd[2] * nr]), t: norm([rd[0] * dr / l, dy / l, rd[2] * dr / l]), a: ar, r };
}
function heap() {
  const g = lathe(HEAP, 56);
  for (let k = 0; k < g.p.length; k += 3) { // lumpy surface
    const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], r = Math.hypot(x, z) || 1, lump = (fbm(x * 90 + 5, z * 90, 311) - 0.5) * 0.007 + (fbm(x * 30, z * 30 + 7, 313) - 0.5) * 0.008;
    const w = smoothstep(0.052, 0.07, y);
    g.p[k + 1] = y + lump * w; g.p[k] = x * (1 + lump * 0.3 * w / Math.max(r, 0.01)); g.p[k + 2] = z * (1 + lump * 0.3 * w / Math.max(r, 0.01));
  }
  return planar(g, 0.075, 0.04);
}
function grains(n) {
  const groups = [[], [], [], []], cols = [0xdccb98, 0xd9ad55, 0xc78030, 0xe6dcbf];
  for (let i = 0; i < n; i++) {
    const phi = rn(i, 1) * PI * 2, s = Math.pow(rn(i, 2), 0.7), h = heapAt(phi, s * 0.97);
    if (h.r < 0.004 && i % 3) continue;
    const th = rn(i, 3) * PI, ax = norm([h.t[0] * Math.cos(th) + h.a[0] * Math.sin(th) + h.n[0] * (rn(i, 4) - 0.35) * 0.5, h.t[1] * Math.cos(th) + h.a[1] * Math.sin(th) + h.n[1] * (rn(i, 4) - 0.35) * 0.5, h.t[2] * Math.cos(th) + h.a[2] * Math.sin(th) + h.n[2] * (rn(i, 4) - 0.35) * 0.5]);
    const c = [h.p[0] + h.n[0] * 0.0012, h.p[1] + h.n[1] * 0.0012, h.p[2] + h.n[2] * 0.0012];
    const q = rn(i, 5), grp = q < 0.38 ? 0 : q < 0.7 ? 1 : q < 0.85 ? 2 : 3;
    groups[grp].push(spindle(c, ax, 0.0042 + rn(i, 6) * 0.0016, 0.0012 + rn(i, 7) * 0.0003));
  }
  return groups.map((gs, k) => ({ name: 'grain' + k, mat: M(cols[k], 0.55), geo: merge(gs), smooth: false })).filter((p) => p.geo.n);
}
// fried onion: a thin curved ribbon lying on the heap
function onion(i, lenN = 9) {
  const phi = rn(i, 21) * PI * 2, s = 0.25 + rn(i, 22) * 0.65, h0 = heapAt(phi, s), g = new Geo(), w = 0.0011 + rn(i, 23) * 0.0008, len = 0.014 + rn(i, 24) * 0.018;
  let ang = rn(i, 25) * PI * 2, p = [...h0.p]; const pts = [];
  for (let k = 0; k <= lenN; k++) {
    const h = heapAt(Math.atan2(p[0], p[2]), Math.min(0.97, Math.max(0.02, 1 - Math.hypot(p[0], p[2]) / 0.0795 * 0.99 + 0.02)));
    pts.push([h.p[0] + h.n[0] * 0.0018, h.p[1] + h.n[1] * 0.0018 + Math.sin((k / lenN) * PI) * 0.0014, h.p[2] + h.n[2] * 0.0018, h.n]);
    ang += (rn(i * 7 + k, 26) - 0.5) * 0.9; p = [p[0] + Math.cos(ang) * len / lenN, p[1], p[2] + Math.sin(ang) * len / lenN];
  }
  for (let k = 0; k < pts.length; k++) { const a = pts[k], nx = a[3]; const side = norm(cross(nx, [Math.cos(ang), 0, Math.sin(ang)])); g.p.push(a[0] + side[0] * w, a[1] + side[1] * w, a[2] + side[2] * w, a[0] - side[0] * w, a[1] - side[1] * w, a[2] - side[2] * w); g.uv.push(0, 0, 0, 0); }
  for (let k = 0; k < lenN; k++) { const a = k * 2; g.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  return g;
}
// lumpy chicken piece
function chickenPiece(seed, r, flat) {
  const g = scale(sphere(r, 14), 1.25, flat, 0.95);
  for (let k = 0; k < g.p.length; k += 3) {
    const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], n = (fbm(x * 60 + seed, z * 60 + seed * 3, 321) - 0.5) * 0.003 + (fbm(x * 22 + y * 20, z * 22, 323) - 0.5) * 0.004;
    g.p[k] = x + (x / (r * 1.25)) * n; g.p[k + 1] = y + n * 0.6; g.p[k + 2] = z + (z / (r * 0.95)) * n;
  }
  return g;
}

module.exports = function biryani(p) {
  const veg = !!p.veg, parts = [];
  const riceTex = tex(veg ? 'veg_biryani' : 'chicken_biryani_rice'), meatTex = tex('chicken_biryani_meat');
  const b = bowl(); b[0].mat = { color: [1, 1, 1], rough: 0.32, metal: 0, tex: bowlTexture(), key: 'bowl_body' };
  parts.push(...b);
  const rice = heap();
  parts.push({ name: 'rice', mat: riceTex ? { color: [1, 1, 1], rough: 0.6, metal: 0, tex: riceTex, key: 'rice_' + (veg ? 'veg' : 'chicken') } : M(0xe6c26a, 0.6), geo: rice, smooth: true });
  parts.push(...grains(veg ? 1500 : 1700));
  const o1 = [], o2 = [];
  for (let i = 0; i < 34; i++) (i % 3 ? o1 : o2).push(onion(i));
  parts.push({ name: 'onion', mat: M(0x5c3010, 0.5), geo: merge(o1) }, { name: 'onion2', mat: M(0xa8651a, 0.45), geo: merge(o2) });
  if (!veg) {
    const top = heapAt(0.5, 0.88);
    const chk = chickenPiece(3, 0.03, 0.62);
    parts.push({ name: 'chicken', mat: meatTex ? { color: [1, 1, 1], rough: 0.5, metal: 0, tex: meatTex, key: 'meat_biryani' } : M(0xd3a04a, 0.5), geo: planar(mv(at(chk, 0, 0, 0, { rz: 0.25, yaw: 0.6 }), top.p[0] + 0.012, top.p[1] + 0.012, top.p[2]), 0.05, 0.03), smooth: true });
    const h2 = heapAt(2.4, 0.7);
    parts.push({ name: 'chicken2', mat: meatTex ? { color: [1, 1, 1], rough: 0.5, metal: 0, tex: meatTex, key: 'meat_biryani' } : M(0xd3a04a, 0.5), geo: planar(mv(at(chickenPiece(9, 0.018, 0.75), 0, 0, 0, { yaw: 2 }), h2.p[0], h2.p[1] + 0.006, h2.p[2]), 0.05, 0.03), smooth: true });
  } else {
    const dots = (n, seed, color, r, rough, fn) => { const gs = []; for (let i = 0; i < n; i++) { const [x, y, z] = fn(i); gs.push(mv(sphere(r * (0.8 + rn(i, seed) * 0.4), 6), x, y, z)); } return { name: 'veg' + seed, mat: M(color, rough), geo: merge(gs), smooth: true }; };
    const onTop = (i, seed, lift) => { const h = heapAt(rn(i, seed) * PI * 2, 0.15 + rn(i, seed + 1) * 0.8); return [h.p[0] + h.n[0] * lift, h.p[1] + h.n[1] * lift, h.p[2] + h.n[2] * lift]; };
    parts.push(dots(26, 41, 0x4f9a35, 0.0032, 0.45, (i) => onTop(i, 41, 0.002)), dots(9, 43, 0xf1ecdc, 0.007, 0.5, (i) => onTop(i, 43, 0.003)), dots(14, 45, 0xe0702a, 0.0034, 0.5, (i) => onTop(i, 45, 0.002)));
  }
  // herbs and whole spices
  const leaves = []; for (let i = 0; i < 5; i++) { const h = heapAt(rn(i, 51) * PI * 2, 0.35 + rn(i, 52) * 0.6); leaves.push(at(scale(sphere(0.0042, 5), 1.7, 0.15, 1), h.p[0] + h.n[0] * 0.003, h.p[1] + h.n[1] * 0.003, h.p[2] + h.n[2] * 0.003, { yaw: rn(i, 53) * 3, rz: (rn(i, 54) - 0.5) * 0.8 })); }
  parts.push({ name: 'herb', mat: M(0x2f7a28, 0.55), geo: merge(leaves), smooth: true });
  const spice = []; for (let i = 0; i < 6; i++) { const h = heapAt(rn(i, 61) * PI * 2, 0.3 + rn(i, 62) * 0.6); spice.push(spindle([h.p[0] + h.n[0] * 0.003, h.p[1] + h.n[1] * 0.003, h.p[2] + h.n[2] * 0.003], [rn(i, 63) - 0.5, 0.2, rn(i, 64) - 0.5], 0.006, 0.0028)); }
  parts.push({ name: 'cardamom', mat: M(0x8fa05a, 0.5), geo: merge(spice) });
  return parts;
};
module.exports.bowlTexture = bowlTexture;
