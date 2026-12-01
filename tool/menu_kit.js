// Flat-colour shape families for the menu items (see gen_menu_glb.js).
// Every family returns the parts of ONE unit: [{name, mat, geo, smooth?}], base on y = 0,
// centred on x/z, units are metres. mat = {color, rough, metal, key}.
const K = require('./glb_kit.js');
const { PI, hash, fbm, Geo, latheRaw, pose, cloneGeo } = K;

const hexc = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const M = (h, rough = 0.6, metal = 0) => ({ color: hexc(h), rough, metal, tex: null, key: 'c' + h.toString(16) + '_' + rough });
const rn = (i, k = 0) => hash(i, k, 331);

// ------------------------------------------------------------------ geometry
function merge(gs) { const m = new Geo(); for (const g of gs) { const o = m.n; m.p.push(...g.p); m.uv.push(...g.uv); for (const x of g.i) m.i.push(x + o); } return m; }
function orientBy(g, cx, cy, cz) {
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (g.p[a] + g.p[b] + g.p[c]) / 3 - cx, my = (g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3 - cy, mz = (g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; }
  }
  return g;
}
function quad(g, a, b, c, d) { const o = g.n; g.p.push(...a, ...b, ...c, ...d); g.uv.push(0, 0, 0, 0, 0, 0, 0, 0); g.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
function tri(g, a, b, c) { const o = g.n; g.p.push(...a, ...b, ...c); g.uv.push(0, 0, 0, 0, 0, 0); g.i.push(o, o + 1, o + 2); }
function slab(w, h, d) {
  const g = new Geo(), x = w / 2, z = d / 2, v = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [-x, h, -z], [x, h, -z], [x, h, z], [-x, h, z]];
  for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) quad(g, v[f[0]], v[f[1]], v[f[2]], v[f[3]]);
  return orientBy(g, 0, h / 2, 0);
}
const lathe = (pts, seg = 32) => latheRaw(pts, seg);
const cyl = (r, h, seg = 24) => lathe([[0, 0], [r, 0], [r, h], [0, h]], seg);
function sphere(r, seg = 12) { const pts = []; for (let k = 0; k <= seg; k++) { const t = -PI / 2 + (PI * k) / seg; pts.push([Math.cos(t) * r, Math.sin(t) * r + r]); } pts[0][0] = 0; pts[seg][0] = 0; return lathe(pts, seg * 2); } // sits on y = 0
function dome(r, h, seg = 28, rings = 10) { const pts = [[0, 0], [r, 0]]; for (let k = 1; k <= rings; k++) { const t = (PI / 2) * (k / rings); pts.push([Math.cos(t) * r, Math.sin(t) * h]); } pts[pts.length - 1][0] = 0; return lathe(pts, seg); }
const scale = (g, sx, sy, sz) => { for (let k = 0; k < g.p.length; k += 3) { g.p[k] *= sx; g.p[k + 1] *= sy; g.p[k + 2] *= sz; } return g; };
const mv = (g, x = 0, y = 0, z = 0) => pose(g, { tx: x, ty: y, tz: z });
const at = (g, x, y, z, o = {}) => pose(g, { tx: x, ty: y, tz: z, ...o });
// polygon (x,y) extruded along z, centred on z = 0
function extrude(poly, d) {
  const g = new Geo(), n = poly.length; let cx = 0, cy = 0; for (const p of poly) { cx += p[0] / n; cy += p[1] / n; }
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; quad(g, [a[0], a[1], -d / 2], [b[0], b[1], -d / 2], [b[0], b[1], d / 2], [a[0], a[1], d / 2]); }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; tri(g, [cx, cy, (s * d) / 2], [a[0], a[1], (s * d) / 2], [b[0], b[1], (s * d) / 2]); }
  return orientBy(g, cx, cy, 0);
}
// polygon in x/z extruded up from y0 to y0 + h
function prismY(poly, y0, h) {
  const g = new Geo(), n = poly.length; let cx = 0, cz = 0; for (const p of poly) { cx += p[0] / n; cz += p[1] / n; }
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; quad(g, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + h, b[1]], [a[0], y0 + h, a[1]]); }
  for (const y of [y0, y0 + h]) for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; tri(g, [cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]]); }
  return orientBy(g, cx, y0 + h / 2, cz);
}
// annular sector between radii r0..r1, angle +-A/2 about +z, from y0 up h
function arcBand(r0, r1, A, y0, h, N = 10) {
  const g = new Geo(), P = (r, k, y) => { const t = -A / 2 + (A * k) / N; return [r * Math.sin(t), y, r * Math.cos(t)]; };
  for (let k = 0; k < N; k++) {
    quad(g, P(r1, k, y0), P(r1, k + 1, y0), P(r1, k + 1, y0 + h), P(r1, k, y0 + h));
    quad(g, P(r0, k, y0), P(r0, k + 1, y0), P(r0, k + 1, y0 + h), P(r0, k, y0 + h));
    quad(g, P(r0, k, y0 + h), P(r1, k, y0 + h), P(r1, k + 1, y0 + h), P(r0, k + 1, y0 + h));
    quad(g, P(r0, k, y0), P(r1, k, y0), P(r1, k + 1, y0), P(r0, k + 1, y0));
  }
  for (const k of [0, N]) quad(g, P(r0, k, y0), P(r1, k, y0), P(r1, k, y0 + h), P(r0, k, y0 + h));
  return orientBy(g, 0, y0 + h / 2, (r0 + r1) / 2);
}
// wedge: apex at the origin, opening towards +z; one flat-coloured geo per layer
function wedgeBands(R, A, bands, N = 10) {
  const out = []; let y = 0;
  const P = (r, k, yy) => { const t = -A / 2 + (A * k) / N; return [r * Math.sin(t), yy, r * Math.cos(t)]; };
  for (const [h, color, sideColor] of bands) {
    const cut = new Geo(), side = new Geo();
    for (const k of [0, N]) quad(cut, [0, y, 0], P(R, k, y), P(R, k, y + h), [0, y + h, 0]);
    for (let k = 0; k < N; k++) quad(side, P(R, k, y), P(R, k + 1, y), P(R, k + 1, y + h), P(R, k, y + h));
    orientBy(cut, 0, y + h / 2, R * 0.5); orientBy(side, 0, y + h / 2, R * 0.5);
    out.push({ mat: color, geo: cut }, { mat: sideColor || color, geo: side });
    y += h;
  }
  const top = new Geo(); for (let k = 0; k < N; k++) tri(top, [0, y, 0], P(R, k, y), P(R, k + 1, y));
  orientBy(top, 0, y - 0.01, R * 0.5);
  return { parts: out, top, height: y };
}

// ------------------------------------------------------------------ families
// every function: (p) => [{ name, mat, geo, smooth? }]
const cherry = (x, y, z) => [{ name: 'cherry', mat: M(0xb3121f, 0.25), geo: mv(sphere(0.008), x, y, z), smooth: true }, { name: 'stem', mat: M(0x3b6b2a), geo: at(cyl(0.0007, 0.014, 6), x, y + 0.012, z, { rz: 0.4 }) }];
const dots = (n, seed, fn, color, r, rough = 0.7) => { const gs = []; for (let i = 0; i < n; i++) { const [x, y, z] = fn(i); gs.push(mv(sphere(r * (0.7 + rn(i, seed) * 0.6), 6), x, y, z)); } return { name: 'bits', mat: M(color, rough), geo: merge(gs) }; };

// cake / pizza slice standing on y = 0, apex at the origin
function cakeSlice(p) {
  const R = p.R ?? 0.09, A = p.A ?? 0.9, w = wedgeBands(R, A, p.bands.map((b) => [b[0], M(b[1], 0.8), b[2] != null ? M(b[2], 0.7) : null]));
  const parts = w.parts.map((q, i) => ({ name: 'layer' + i, mat: q.mat, geo: q.geo }));
  parts.push({ name: 'top', mat: M(p.top, p.topRough ?? 0.4), geo: w.top });
  const H = w.height, rr = (i, a, b) => a + rn(i, 7) * (b - a);
  if (p.topping === 'cherry') parts.push(...cherry(0, H, R * 0.62));
  if (p.topping === 'cherries') for (const z of [0.4, 0.7]) parts.push(...cherry((z - 0.55) * 0.03, H, R * z));
  if (p.topping === 'berries') parts.push(dots(7, 3, (i) => [(rn(i, 1) - 0.5) * R * 0.5, H + 0.002, R * (0.35 + rn(i, 2) * 0.5)], 0xd01d2c, 0.007, 0.25));
  if (p.topping === 'nuts') parts.push(dots(6, 4, (i) => [(rn(i, 1) - 0.5) * R * 0.5, H + 0.002, R * (0.35 + rn(i, 2) * 0.5)], 0xd9a35a, 0.006));
  if (p.topping === 'rings') parts.push(dots(3, 5, (i) => [(i - 1) * 0.022, H + 0.002, R * (0.5 + 0.1 * (i % 2))], 0xf2c94c, 0.012));
  if (p.topping === 'swirl') parts.push({ name: 'swirl', mat: M(0xf8f4ea, 0.5), geo: mv(scale(sphere(0.014), 1, 0.7, 1), 0, H, R * 0.6), smooth: true });
  return parts;
}
function pizzaSlice(p) {
  const R = p.R ?? 0.11, A = p.A ?? 0.98, H = 0.011, parts = [];
  const base = wedgeBands(R, A, [[H, M(p.crust ?? 0xdcae6a, 0.8)]]);
  parts.push({ name: 'crust', mat: M(p.crust ?? 0xdcae6a, 0.8), geo: merge(base.parts.map((q) => q.geo)) });
  const sauce = new Geo(); { const N = 10, P = (r, k) => { const t = -A / 2 + (A * k) / N; return [r * Math.sin(t) * 0.98, H + 0.0006, r * Math.cos(t) - 0.004]; }; for (let k = 0; k < N; k++) tri(sauce, [0, H + 0.0006, 0.002], P(R - 0.014, k), P(R - 0.014, k + 1)); orientBy(sauce, 0, 0, 0); for (let t = 0; t < sauce.i.length; t += 3) { const a = sauce.i[t] * 3, b = sauce.i[t + 1] * 3, c = sauce.i[t + 2] * 3; const ny = (sauce.p[b + 2] - sauce.p[a + 2]) * (sauce.p[c] - sauce.p[a]) - (sauce.p[b] - sauce.p[a]) * (sauce.p[c + 2] - sauce.p[a + 2]); if (ny < 0) { const q = sauce.i[t + 1]; sauce.i[t + 1] = sauce.i[t + 2]; sauce.i[t + 2] = q; } } }
  parts.push({ name: 'cheese', mat: M(p.cheese, 0.45), geo: sauce });
  parts.push({ name: 'rim', mat: M(p.crust ?? 0xdcae6a, 0.8), geo: arcBand(R - 0.012, R, A, 0, H + 0.007) });
  for (const [ti, t] of (p.toppings || []).entries()) {
    parts.push(dots(t.n, 40 + ti, (i) => { const r = R * (0.3 + rn(i, 11 + ti) * 0.55), a = (rn(i, 13 + ti) - 0.5) * A * 0.8; return [Math.sin(a) * r, H + 0.002, Math.cos(a) * r]; }, t.c, t.r, 0.5));
  }
  return parts;
}
// stacked flat layers (rectangular cake pieces, patties...)
function layeredBlock(p) {
  const parts = []; let y = 0;
  (p.bands || []).forEach(([h, c, inset], i) => { parts.push({ name: 'band' + i, mat: M(c, 0.8), geo: mv(slab(p.w - (inset || 0), h, p.d - (inset || 0)), 0, y, 0) }); y += h; });
  parts.push({ name: 'top', mat: M(p.top, p.topRough ?? 0.4), geo: mv(slab(p.w, p.topH ?? 0.008, p.d), 0, y, 0) }); y += p.topH ?? 0.008;
  if (p.topping === 'disc') parts.push({ name: 'disc', mat: M(0xf3eee0, 0.4), geo: at(cyl(0.017, 0.003, 18), p.w * 0.1, y + 0.012, 0, { rx: 0.9 }) });
  if (p.topping === 'stick') parts.push({ name: 'stick', mat: M(0x1e1008, 0.3), geo: at(cyl(0.004, p.w * 0.9, 8), -p.w * 0.45, y + 0.006, 0, { rz: PI / 2 }) });
  if (p.topping === 'seeds') parts.push(dots(26, 6, (i) => [(rn(i, 1) - 0.5) * p.w * 0.85, y + 0.001, (rn(i, 2) - 0.5) * p.d * 0.85], 0xe8d9a8, 0.0035));
  if (p.topping === 'nuts') parts.push(dots(8, 7, (i) => [(rn(i, 1) - 0.5) * p.w * 0.8, y + 0.001, (rn(i, 2) - 0.5) * p.d * 0.8], 0xd6a35b, 0.006));
  if (p.topping === 'cherry') parts.push(...cherry(0, y, 0));
  return parts;
}
function cylCake(p) {
  const r = p.r ?? 0.055, h = p.h ?? 0.07, parts = [];
  parts.push({ name: 'board', mat: M(0xcfb77a, 0.4, 0.3), geo: cyl(r + 0.012, 0.004, 28) });
  parts.push({ name: 'body', mat: M(p.side, 0.7), geo: mv(cyl(r, h, 28), 0, 0.004, 0), smooth: true });
  parts.push({ name: 'cream', mat: M(p.top, 0.5), geo: mv(scale(sphere(r * 0.8, 10), 1, 0.14, 1), 0, 0.004 + h - 0.001, 0), smooth: true });
  parts.push(dots(18, 8, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * r * 0.7; return [Math.sin(a) * rr, h + 0.012, Math.cos(a) * rr]; }, 0x2a160c, 0.0045, 0.4));
  parts.push(...cherry(0, h + 0.012, 0).map((q) => ({ ...q, geo: q.geo })));
  return parts;
}
// breads
function slices(p) { // one flat slice lying down, polygon with a rounded top
  const w = p.w ?? 0.09, h = p.h ?? 0.09, poly = [];
  poly.push([-w / 2, 0], [w / 2, 0], [w / 2, h * 0.6]);
  for (let k = 1; k <= 6; k++) { const t = (k / 7) * PI; poly.push([Math.cos(t) * w * (p.arch ? 0.5 : 0.62), h * 0.6 + Math.sin(t) * h * 0.4]); }
  poly.push([-w / 2, h * 0.6]);
  poly.reverse();
  const sc = (q, s) => q.map(([x, y]) => [x * s, (y - h * 0.4) * s + h * 0.4]);
  return [
    { name: 'crust', mat: M(p.crust, 0.7), geo: at(extrude(poly, p.t ?? 0.012), 0, 0, 0, { rx: -PI / 2 }) },
    { name: 'crumb', mat: M(p.crumb, 0.85), geo: at(extrude(sc(poly, 0.9), (p.t ?? 0.012) + 0.0006), 0, 0.0003, 0, { rx: -PI / 2 }) },
  ];
}
function bun(p) { return [{ name: 'bun', mat: M(p.c ?? 0xd98c38, 0.45), geo: dome(p.r ?? 0.045, p.h ?? 0.042), smooth: true }, ...(p.seeds ? [dots(10, 9, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * (p.r ?? 0.045) * 0.6; return [Math.sin(a) * rr, (p.h ?? 0.042) * Math.sqrt(1 - (rr / (p.r ?? 0.045)) ** 2) , Math.cos(a) * rr]; }, 0xf1e3b8, 0.003)] : [])]; }
function muffinLike(p) {
  const r = p.r ?? 0.04, parts = [{ name: 'liner', mat: M(p.liner, 0.7), geo: lathe([[0, 0], [r * 0.7, 0], [r * 1.02, 0.03], [r * 1.0, 0.031], [r * 0.68, 0.002], [0, 0.002]], 24) }];
  parts.push({ name: 'top', mat: M(p.top, 0.6), geo: mv(scale(sphere(r * 1.12, 10), 1, 0.62, 1), 0, 0.012, 0), smooth: true });
  if (p.chips) parts.push(dots(14, 10, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * r * 0.75; return [Math.sin(a) * rr, 0.012 + r * 0.7 * Math.sqrt(1 - (rr / (r * 1.12)) ** 2) - 0.002, Math.cos(a) * rr]; }, p.chips, 0.004));
  return parts;
}
function chocBall() {
  return [
    { name: 'cup', mat: M(0xdfe6f5, 0.8), geo: lathe([[0, 0], [0.02, 0], [0.034, 0.022], [0.032, 0.023], [0.019, 0.002], [0, 0.002]], 18) },
    { name: 'ball', mat: M(0x1a0d08, 0.22), geo: mv(scale(sphere(0.031, 12), 1, 0.85, 1), 0, 0.012, 0), smooth: true },
    dots(10, 11, (i) => { const a = rn(i, 1) * PI * 2, rr = rn(i, 2) * 0.02; return [Math.sin(a) * rr, 0.012 + 0.0262 * Math.sqrt(1 - (rr / 0.031) ** 2), Math.cos(a) * rr]; }, 0xf2ead8, 0.0022, 0.4),
  ];
}
function croissant(p) {
  const parts = [], N = 9;
  for (let k = 0; k < N; k++) {
    const t = -1.15 + (2.3 * k) / (N - 1), r = 0.008 + 0.017 * Math.sin((PI * k) / (N - 1)) ** 0.8, x = Math.sin(t) * 0.05, z = (1 - Math.cos(t)) * -0.05 + 0.03;
    parts.push({ name: 'seg' + k, mat: M(0xc98a3c, 0.55), geo: mv(scale(sphere(r, 8), 1, 0.9, 1.25), x, 0, z), smooth: true });
    if (p.glaze) parts.push({ name: 'glaze' + k, mat: M(p.glaze, 0.25), geo: mv(scale(sphere(r * 1.0, 8), 1.02, 0.55, 1.27), x, r * 0.55, z), smooth: true });
  }
  return parts;
}
// savoury
function samosa(p) { return [{ name: 'samosa', mat: M(p.c ?? 0xd9923e, 0.55), geo: lathe([[0, 0], [0.05, 0], [0.047, 0.016], [0.03, 0.036], [0.012, 0.05], [0, 0.054]], 3), smooth: true }]; }
const roll = (p) => [{ name: 'roll', mat: M(p.c ?? 0xb9772c, 0.5), geo: at(cyl(p.r ?? 0.014, p.len ?? 0.1, 14), -(p.len ?? 0.1) / 2, p.r ?? 0.014, 0, { rz: -PI / 2 }), smooth: true }, { name: 'end', mat: M(p.end ?? 0xe6c070, 0.7), geo: at(cyl((p.r ?? 0.014) * 0.7, 0.004, 10), (p.len ?? 0.1) / 2, p.r ?? 0.014, 0, { rz: -PI / 2 }) }];
const croquette = (p) => [{ name: 'croq', mat: M(0x9a5a22, 0.8), geo: at(scale(sphere(0.017, 8), 2.3, 1, 1), 0, 0, 0), smooth: true }, dots(10, 12, (i) => [(rn(i, 1) - 0.5) * 0.06, 0.025 * rn(i, 2) + 0.008, (rn(i, 3) - 0.5) * 0.02], 0xd9a860, 0.0025)];
const poppers = () => { const gs = [], pos = [[-0.02, 0, -0.012], [0.02, 0, -0.012], [0, 0, 0.022], [0, 0.022, -0.002]]; return [{ name: 'balls', mat: M(0x8a4f22, 0.8), geo: merge(pos.map(([x, y, z]) => mv(sphere(0.017, 8), x, y, z))), smooth: true }, dots(14, 13, (i) => [(rn(i, 1) - 0.5) * 0.05, rn(i, 2) * 0.04 + 0.005, (rn(i, 3) - 0.5) * 0.05], 0xd0a060, 0.003)]; };
function patty(p) {
  const w = p.w ?? 0.075;
  return [{ name: 'base', mat: M(p.c ?? 0xd48f36, 0.6), geo: slab(w, 0.018, w) }, { name: 'top', mat: M(p.top ?? 0xefc470, 0.5), geo: mv(slab(w * 0.9, 0.006, w * 0.9), 0, 0.018, 0) }, dots(8, 14, (i) => [(rn(i, 1) - 0.5) * w * 0.7, 0.025, (rn(i, 2) - 0.5) * w * 0.7], 0xfbe3a2, 0.004)];
}
function dumplings() {
  const parts = [{ name: 'steamer', mat: M(0xc9a05f, 0.8), geo: lathe([[0, 0], [0.07, 0], [0.074, 0.05], [0.07, 0.05], [0.066, 0.004], [0, 0.004]], 28) }, { name: 'band', mat: M(0xa07a3f, 0.8), geo: mv(cyl(0.0745, 0.006, 28), 0, 0.02, 0) }];
  const gs = []; for (let k = 0; k < 7; k++) { const a = (k / 7) * PI * 2, r = k < 6 ? 0.04 : 0; gs.push(at(scale(sphere(0.019, 8), 1.2, 0.8, 1), Math.sin(a) * r, 0.004, Math.cos(a) * r, { yaw: a })); }
  parts.push({ name: 'dumplings', mat: M(0xf1e6cf, 0.6), geo: merge(gs), smooth: true });
  return parts;
}
// sandwiches / burgers
function sandwich(p) {
  const tri3 = [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04]], parts = [], hh = 0.011, fh = 0.01;
  for (const [i, off] of [[0, -0.046], [1, 0.046]]) {
    const poly = tri3.map(([x, z]) => (i ? [-x, -z] : [x, z]));
    const g = (y0, h, c, n, sc = 1) => parts.push({ name: n + i, mat: M(c, 0.8), geo: mv(prismY(poly.map(([x, z]) => [x * sc, z * sc]), y0, h), off, 0, 0) });
    g(0, hh, p.bread, 'bb'); g(hh, fh, p.fill, 'ff', 0.94); g(hh + fh, hh * 0.9, p.bread2 ?? p.bread, 'bt');
    if (p.green) g(hh + fh * 0.4, fh * 0.5, p.green, 'gg', 0.97);
  }
  return parts;
}
function longSandwich(p) {
  const parts = [{ name: 'bottom', mat: M(p.bun, 0.6), geo: mv(scale(sphere(0.04, 10), 2.4, 0.35, 0.95), 0, 0, 0), smooth: true }, { name: 'fill', mat: M(p.fill, 0.7), geo: mv(slab(0.15, 0.012, 0.06), 0, 0.012, 0) }, { name: 'topbun', mat: M(p.bun, 0.55), geo: mv(scale(sphere(0.04, 10), 2.4, 0.5, 0.95), 0, 0.024, 0), smooth: true }];
  if (p.green) parts.push({ name: 'leaf', mat: M(p.green, 0.7), geo: mv(slab(0.14, 0.006, 0.07), 0, 0.02, 0) });
  return parts;
}
function burger(p) {
  const parts = [{ name: 'bun1', mat: M(0xd9923e, 0.5), geo: mv(scale(sphere(0.045, 10), 1, 0.4, 1), 0, 0, 0), smooth: true }];
  let y = 0.016;
  const layer = (n, c, r, h, sq) => { parts.push({ name: n, mat: M(c, 0.6), geo: mv(sq ? slab(r * 1.9, h, r * 1.9) : cyl(r, h, 22), 0, y, 0) }); y += h; };
  layer('patty', p.patty, 0.04, 0.015); if (p.cheese) layer('cheese', 0xf2c230, 0.044, 0.004, true); layer('tomato', 0xd8402c, 0.04, 0.006); layer('lettuce', 0x6fae3a, 0.047, 0.006);
  parts.push({ name: 'bun2', mat: M(0xdb9a46, 0.45), geo: mv(dome(0.047, 0.036), 0, y, 0), smooth: true });
  parts.push(dots(10, 15, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * 0.03; return [Math.sin(a) * rr, y + 0.036 * Math.sqrt(1 - (rr / 0.047) ** 2), Math.cos(a) * rr]; }, 0xf3e6bf, 0.0028));
  return parts;
}
// bowls and plates of food
const bowlShell = (r, h, c, rim) => [{ name: 'bowl', mat: M(c, 0.35), geo: lathe([[0, 0], [r * 0.5, 0], [r * 0.85, h * 0.4], [r, h], [r * 0.95, h + 0.0015], [r * 0.82, h * 0.88], [r * 0.45, h * 0.12], [0, h * 0.1]], 28), smooth: true }, { name: 'rim', mat: M(rim, 0.4), geo: mv(lathe([[r * 1.004, 0], [r * 1.004, 0.004], [r * 0.9, 0.004], [r * 0.9, 0]], 28), 0, h - 0.004, 0) }];
function curry(p) {
  const r = 0.058, h = 0.046, parts = bowlShell(r, h, p.bowl ?? 0xf0e6d0, p.rim ?? 0xa85a2a);
  parts.push({ name: 'sauce', mat: M(p.sauce, 0.4), geo: mv(cyl(r * 0.9, 0.002, 26), 0, h * 0.82, 0) });
  parts.push({ name: 'cream', mat: M(0xfaf0dc, 0.4), geo: mv(scale(sphere(0.012, 8), 2, 0.2, 1), 0.012, h * 0.82, -0.008), smooth: true });
  parts.push(dots(p.chunks ?? 4, 16, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * r * 0.6; return [Math.sin(a) * rr, h * 0.84, Math.cos(a) * rr]; }, p.chunk ?? 0xb55a28, 0.0085, 0.5));
  if (p.leg) parts.push({ name: 'leg', mat: M(0xb0602a, 0.5), geo: at(scale(sphere(0.012, 8), 1, 1, 2.6), 0.012, h * 0.82, 0.0, { yaw: 0.8 }), smooth: true });
  parts.push(dots(10, 17, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * r * 0.7; return [Math.sin(a) * rr, h * 0.835, Math.cos(a) * rr]; }, 0x3f7f2a, 0.0028));
  return parts;
}
function pastaPlate(p) {
  const parts = bowlShell(0.075, 0.032, 0xf0e6d0, 0xa85a2a), rings = [];
  for (let i = 0; i < 24; i++) { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * 0.04; rings.push(at(lathe([[0.02, 0.0], [0.024, 0.002], [0.02, 0.004], [0.016, 0.002]], 10), Math.sin(a) * rr, 0.012 + rn(i, 3) * 0.022, Math.cos(a) * rr, { rx: (rn(i, 4) - 0.5) * 0.8, rz: (rn(i, 5) - 0.5) * 0.8 })); }
  parts.push({ name: 'pasta', mat: M(p.pasta, 0.6), geo: merge(rings), smooth: true });
  parts.push({ name: 'mound', mat: M(p.pasta, 0.6), geo: mv(scale(sphere(0.04, 8), 1, 0.4, 1), 0, 0.008, 0), smooth: true });
  parts.push(dots(18, 18, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * 0.038; return [Math.sin(a) * rr, 0.02 + rn(i, 3) * 0.02, Math.cos(a) * rr]; }, p.fleck, 0.004));
  if (p.chicken) parts.push(dots(5, 19, (i) => [(i - 2) * 0.014, 0.036, 0.005 * (i % 2)], 0xe6c48c, 0.0085, 0.6));
  parts.push({ name: 'toast', mat: M(0xc78f45, 0.7), geo: at(slab(0.045, 0.012, 0.045), 0.05, 0.016, 0.03, { yaw: 0.5, rz: 0.25 }) });
  return parts;
}
function riceBowl(p) {
  const r = 0.06, h = 0.045, parts = bowlShell(r, h, p.bowl ?? 0xf0e6d0, p.rim ?? 0xa85a2a);
  parts.push({ name: 'rice', mat: M(p.rice, 0.8), geo: mv(scale(sphere(0.052, 10), 1, 0.55, 1), 0, h * 0.62, 0), smooth: true });
  parts.push(dots(30, 20, (i) => { const a = rn(i, 1) * PI * 2, rr = Math.sqrt(rn(i, 2)) * 0.045; return [Math.sin(a) * rr, h * 0.62 + 0.052 * 0.55 * Math.sqrt(Math.max(0, 1 - (rr / 0.052) ** 2)) , Math.cos(a) * rr]; }, p.bits, 0.0045, 0.6));
  if (p.top) parts.push(dots(5, 21, (i) => { const a = rn(i, 1) * PI * 2, rr = rn(i, 2) * 0.03; return [Math.sin(a) * rr, h * 0.62 + 0.026, Math.cos(a) * rr]; }, p.top, 0.008, 0.6));
  return parts;
}
function yogurt() {
  const r = 0.06, h = 0.045, parts = bowlShell(r, h, 0xa65b33, 0x7d3f20);
  parts.push({ name: 'curd', mat: M(0xf6f1e4, 0.5), geo: mv(cyl(r * 0.9, 0.002, 26), 0, h * 0.8, 0) });
  parts.push({ name: 'jam', mat: M(0xb3122a, 0.3), geo: mv(scale(sphere(0.012, 8), 1.6, 0.25, 1.2), 0.008, h * 0.8, 0.004), smooth: true });
  return parts;
}
function comboPlate(p) { // roti + small curry cup + onion cup on one small plate
  const parts = [{ name: 'dish', mat: M(0xf0e6d0, 0.35), geo: lathe([[0, 0], [0.05, 0], [0.08, 0.012], [0.082, 0.02], [0.078, 0.021], [0.07, 0.014], [0, 0.008]], 28) }];
  parts.push({ name: 'roti', mat: M(0xe3c487, 0.85), geo: at(cyl(0.062, 0.004, 24), 0.012, 0.012, -0.012, { rz: 0.08 }) });
  parts.push(...curryCup(p).map((q) => ({ ...q, geo: mv(q.geo, -0.012, 0.01, 0.014) })));
  parts.push({ name: 'onion', mat: M(0xc95a7a, 0.6), geo: mv(scale(sphere(0.016, 8), 1, 0.6, 1), 0.04, 0.012, 0.03), smooth: true });
  return parts;
}
function curryCup(p) {
  return [{ name: 'cup', mat: M(0xf3ead6, 0.35), geo: lathe([[0, 0], [0.018, 0], [0.03, 0.03], [0.028, 0.031], [0.016, 0.004], [0, 0.003]], 18) }, { name: 'gravy', mat: M(p.sauce, 0.4), geo: mv(cyl(0.026, 0.002, 18), 0, 0.026, 0) }, dots(5, 22, (i) => [(rn(i, 1) - 0.5) * 0.03, 0.03, (rn(i, 2) - 0.5) * 0.03], p.chunk ?? 0xb55a28, 0.008, 0.5)];
}
// drinks
function tallGlass(p) {
  const parts = [{ name: 'foot', mat: M(0xdce6ee, 0.15, 0.1), geo: lathe([[0, 0], [0.03, 0], [0.032, 0.004], [0.01, 0.01], [0.0035, 0.02], [0, 0.02]], 18) }, { name: 'stem', mat: M(0xdce6ee, 0.15), geo: mv(cyl(0.0045, 0.03, 10), 0, 0.012, 0) }];
  parts.push({ name: 'bowl', mat: M(0xdce6ee, 0.15), geo: mv(lathe([[0, 0], [0.012, 0], [0.03, 0.03], [0.034, 0.045]].map(([r, y]) => [r, y]), 18), 0, 0.04, 0) });
  parts.push({ name: 'drink', mat: M(p.liquid, 0.2), geo: mv(lathe([[0, 0], [0.011, 0], [0.028, 0.034], [0.0325, 0.062], [0, 0.062]], 18), 0, 0.044, 0), smooth: true });
  if (p.foam) parts.push({ name: 'foam', mat: M(p.foam, 0.6), geo: mv(scale(sphere(0.031, 8), 1, 0.45, 1), 0, 0.098, 0), smooth: true });
  if (p.straw) parts.push({ name: 'straw', mat: M(p.straw, 0.5), geo: at(cyl(0.0022, 0.1, 6), 0.012, 0.05, 0, { rz: -0.18 }) });
  if (p.lime) parts.push({ name: 'lime', mat: M(0xb9d83a, 0.5), geo: at(cyl(0.017, 0.003, 14), 0.02, 0.1, 0, { rz: 0.5 }) });
  if (p.cherry) parts.push(...cherry(0, 0.108, 0));
  return parts;
}
function cupSaucer(p) {
  const parts = [{ name: 'saucer', mat: M(0xf0e6d0, 0.35), geo: lathe([[0, 0], [0.03, 0], [0.058, 0.01], [0.06, 0.012], [0.056, 0.013], [0.03, 0.006], [0, 0.006]], 28), smooth: true }, { name: 'rim', mat: M(0xa85a2a, 0.4), geo: mv(lathe([[0.0608, 0], [0.0608, 0.002], [0.055, 0.002], [0.055, 0]], 28), 0, 0.011, 0) }];
  parts.push({ name: 'cup', mat: M(0xf3ead6, 0.35), geo: lathe([[0, 0], [0.018, 0], [0.034, 0.03], [0.036, 0.048], [0.034, 0.049], [0.032, 0.046], [0.016, 0.004], [0, 0.003]].map(([r, y]) => [r, y + 0.007]), 24), smooth: true });
  parts.push({ name: 'handle', mat: M(0xf3ead6, 0.35), geo: at(lathe([[0.011, 0.0], [0.014, 0.003], [0.011, 0.006], [0.008, 0.003]], 8), 0.043, 0.035, 0, { rz: PI / 2 }) });
  parts.push({ name: 'coffee', mat: M(p.liquid, 0.3), geo: mv(cyl(0.03, 0.002, 22), 0, 0.052, 0) });
  if (p.foam) parts.push({ name: 'foam', mat: M(p.foam, 0.7), geo: mv(scale(sphere(0.028, 8), 1, 0.2, 1), 0, 0.052, 0), smooth: true });
  if (p.choc) parts.push(dots(12, 23, (i) => [(rn(i, 1) - 0.5) * 0.04, 0.056, (rn(i, 2) - 0.5) * 0.04], 0x2a160c, 0.0022));
  parts.push(dots(3, 24, (i) => [-0.04 + i * 0.01, 0.015, 0.04], 0x4a2c18, 0.005));
  return parts;
}
function fruitCup(p) { // clear cup full of fruit pieces
  const parts = [{ name: 'base', mat: M(0xd9e2e8, 0.2), geo: cyl(0.032, 0.003, 18) }, { name: 'rim', mat: M(0xd9e2e8, 0.2), geo: mv(lathe([[0.034, 0], [0.037, 0.003], [0.034, 0.006]], 18), 0, 0.085, 0) }];
  (p.colors || []).forEach((c, ci) => {
    const gs = []; for (let i = 0; i < 16; i++) { const a = rn(i, 30 + ci) * PI * 2, rr = Math.sqrt(rn(i, 31 + ci)) * 0.026; gs.push(at(slab(0.018, 0.012, 0.018), Math.sin(a) * rr, 0.004 + rn(i, 32 + ci) * 0.075, Math.cos(a) * rr, { yaw: rn(i, 33) * 3, rx: rn(i, 34) * 0.5 })); }
    parts.push({ name: 'fruit' + ci, mat: M(c, 0.5), geo: merge(gs) });
  });
  return parts;
}
function parfait(p) {
  const parts = [{ name: 'foot', mat: M(0xdce6ee, 0.15), geo: lathe([[0, 0], [0.026, 0], [0.028, 0.004], [0.008, 0.01], [0.0035, 0.03], [0, 0.03]], 16) }];
  let y = 0.026; for (const [c, h] of [[0xf8f2e6, 0.018], [0xcf2b3a, 0.016], [0xf8f2e6, 0.016], [0xe8a23a, 0.014]]) { parts.push({ name: 'lay' + y.toFixed(3), mat: M(c, 0.5), geo: mv(cyl(0.031, h, 16), 0, y, 0) }); y += h; }
  parts.push({ name: 'cream', mat: M(0xfbf6ec, 0.5), geo: mv(scale(sphere(0.03, 8), 1, 0.5, 1), 0, y - 0.004, 0), smooth: true });
  parts.push(...cherry(0, y + 0.012, 0));
  return parts;
}

module.exports = { M, hexc, rn, merge, slab, cyl, sphere, dome, scale, mv, at, lathe, quad, tri, orientBy, extrude, prismY, arcBand, wedgeBands,
  FAMILY: { cakeSlice, pizzaSlice, layeredBlock, cylCake, slices, bun, muffinLike, chocBall, croissant, samosa, roll, croquette, poppers, patty, dumplings, sandwich, longSandwich, burger, curry, pastaPlate, riceBowl, yogurt, comboPlate, tallGlass, cupSaucer, fruitCup, parfait } };
