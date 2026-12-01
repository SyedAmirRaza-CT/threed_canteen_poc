// Generates three bakery showcase models into assets/models/parts/ (put on plates by gen_plated_glb.js) from the
// reference photos in D:\WORKSPACE\productImages (24 turntable frames each):
//   product12 -> oat_cookie_stack.glb      pale oatmeal cookies, stacked, one leaning
//   product13 -> digestive_biscuits.glb    round golden biscuits, stacked, one leaning
//   product15 -> chocolate_cake_slices.glb two layered chocolate cake slices with
//                                          rosettes and white chocolate discs
//
// Built procedurally (the photos are 360 px, far too small to scan): shapes are
// measured by eye, surface detail is painted into small embedded PNG textures.
// Units are metres, base on y = 0, front faces +z.
// Run:  node tool/gen_bakery_glb.js
const K = require('./glb_kit.js');
const { path, PI, hash, fbm, vnoise, Img, mix, shade, Geo, latheRaw, orient, pose, writeGlb } = K;

const OUT = path.join(__dirname, '..', 'assets', 'models', 'parts');
const R = (i, k, s = 0) => hash(i, k, 71 + s);

function bounds(parts) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.geo.p[k + c]); mx[c] = Math.max(mx[c], p.geo.p[k + c]); }
  return { w: +(mx[0] - mn[0]).toFixed(3), h: +(mx[1] - mn[1]).toFixed(3), d: +(mx[2] - mn[2]).toFixed(3), min: mn.map((v) => +v.toFixed(3)), max: mx.map((v) => +v.toFixed(3)) };
}
// drop the finished model onto y = 0 and centre it on x/z
function ground(parts) {
  const b = bounds(parts), dx = -(b.min[0] + b.max[0]) / 2, dy = -b.min[1], dz = -(b.min[2] + b.max[2]) / 2;
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) { p.geo.p[k] += dx; p.geo.p[k + 1] += dy; p.geo.p[k + 2] += dz; }
}

// ============================================================ cookies
const TOPS = 0.12; // metres covered by a cookie texture
// a thick rounded disc with a lumpy baked surface and a wobbly outline
function cookie(seed, rad, thick, bumpAmp, wobble) {
  const sr = rad / 0.0475, st = thick / 0.0216;
  const pts = [[0, -0.0085], [0.036, -0.0085], [0.044, -0.006], [0.0475, -0.001], [0.0472, 0.003], [0.043, 0.0075], [0.034, 0.0098], [0.02, 0.0105], [0, 0.0108]].map(([r, y]) => [r * sr, y * st * (thick > 0.0105 ? 1 : 1)]);
  const g = latheRaw(pts, 56);
  for (let k = 0; k < g.p.length; k += 3) {
    let x = g.p[k], y = g.p[k + 1], z = g.p[k + 2];
    const r = Math.hypot(x, z) || 1e-6, ang = Math.atan2(x, z);
    const bump = ((fbm(x * 260 + seed * 7, z * 260 + seed * 3, 51) - 0.5) * 0.0022 + (fbm(x * 80 + seed, z * 80 - seed, 53) - 0.5) * 0.0034) * bumpAmp;
    const outline = 1 + (vnoise(Math.cos(ang) * 1.6 + seed * 5, Math.sin(ang) * 1.6 + seed, 55) - 0.5) * wobble;
    y += bump * Math.min(1, Math.abs(y) / 0.008);
    const dr = bump * 0.8 * (r / rad) + (outline - 1) * r;
    g.p[k] = x + (x / r) * dr; g.p[k + 1] = y; g.p[k + 2] = z + (z / r) * dr;
  }
  for (let k = 0; k < g.p.length / 3; k++) { g.uv[k * 2] = g.p[k * 3] / TOPS + 0.5; g.uv[k * 2 + 1] = g.p[k * 3 + 2] / TOPS + 0.5; }
  return g;
}

// pale oatmeal cookie: golden, pitted, thick with rolled oats on top
function oatTexture() {
  const W = 512, H = 512, img = new Img(W, H), HALF = 0.046 / TOPS;
  const BASE = [0.86, 0.69, 0.42], DARK = [0.68, 0.48, 0.24], PALE = [0.96, 0.86, 0.62];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(1.3, Math.hypot(x / W - 0.5, y / H - 0.5) / HALF), n = fbm(x / 12, y / 12, 91), n2 = fbm(x / 3, y / 3, 93);
    let c = mix(BASE, DARK, Math.max(0, Math.min(0.7, (n - 0.4) * 1.5)));
    if (d > 0.82) c = mix(c, DARK, Math.min(0.85, (d - 0.82) * 2.6));
    img.set(x, y, shade(c, 0.92 + n2 * 0.2), 1);
  }
  const spot = (i, k, rmax) => { const a = R(i, k) * PI * 2, r = Math.sqrt(R(i, k + 1)) * rmax * HALF; return [(0.5 + Math.cos(a) * r) * W, (0.5 + Math.sin(a) * r) * H]; };
  for (let i = 0; i < 1500; i++) { const [x, y] = spot(i, 1, 0.99); img.ellipse(x, y, 2 + R(i, 3) * 3.5, 1.2 + R(i, 4) * 1.8, mix(PALE, BASE, R(i, 5) * 0.5), 0.85, R(i, 6) * PI); } // oat flakes
  for (let i = 0; i < 90; i++) { const [x, y] = spot(i, 21, 0.9); img.ellipse(x, y, 2.5 + R(i, 23) * 3, 1.6 + R(i, 24) * 2, shade(DARK, 0.75), 0.6, R(i, 25) * PI); } // toasted bits
  for (let i = 0; i < 10; i++) { // cracks
    let [x, y] = spot(i, 81, 0.85), ang = R(i, 83) * PI * 2;
    for (let k = 0; k < 20; k++) { img.ellipse(x, y, 1.4, 1.0, shade(DARK, 0.7), 0.5, ang); x += Math.cos(ang) * 2.4; y += Math.sin(ang) * 2.4; ang += (fbm(k / 5, i, 7) - 0.5) * 0.9; }
  }
  return img.png();
}

// digestive biscuit: even tan, fine speckle, darker toasted rim, faint dot pattern
function digestiveTexture() {
  const W = 512, H = 512, img = new Img(W, H), HALF = 0.05 / TOPS;
  const BASE = [0.85, 0.67, 0.4], DARK = [0.7, 0.5, 0.25], LIGHT = [0.93, 0.8, 0.56];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(1.3, Math.hypot(x / W - 0.5, y / H - 0.5) / HALF), n = fbm(x / 22, y / 22, 111), n2 = fbm(x / 2.5, y / 2.5, 113);
    let c = mix(BASE, DARK, Math.max(0, Math.min(0.5, (n - 0.45) * 1.4)));
    if (d > 0.86) c = mix(c, DARK, Math.min(0.9, (d - 0.86) * 4));
    img.set(x, y, shade(c, 0.94 + n2 * 0.14), 1);
  }
  // pressed dot pattern on the face
  const cx = W / 2, cy = H / 2;
  for (let gy = -7; gy <= 7; gy++) for (let gx = -7; gx <= 7; gx++) {
    const x = cx + (gx + (gy & 1) * 0.5) * 20, y = cy + gy * 17;
    if (Math.hypot(x - cx, y - cy) < HALF * W * 0.74) { img.ellipse(x, y, 5.5, 4.2, LIGHT, 0.55, 0); img.ellipse(x + 1.5, y + 1.5, 4, 3, shade(DARK, 0.9), 0.18, 0); }
  }
  for (let i = 0; i < 700; i++) { const a = R(i, 1) * PI * 2, r = Math.sqrt(R(i, 2)) * 0.97 * HALF; img.ellipse((0.5 + Math.cos(a) * r) * W, (0.5 + Math.sin(a) * r) * H, 1 + R(i, 3) * 1.8, 0.8 + R(i, 4) * 1.2, i % 3 ? shade(DARK, 0.7) : LIGHT, 0.7, R(i, 5) * PI); } // bran flecks
  return img.png();
}

// single cookies; gen_plated_glb.js piles them up on the plates
function oatCookie() {
  const T = 0.0145;
  return { parts: [{ name: 'cookie', mat: 'oat', geo: pose(cookie(1, 0.045, T, 1, 0.12), { ty: T * 0.45 }) }], mats: { oat: { tex: 'oat', rough: 0.93 } }, tex: { oat: oatTexture() } };
}
function digestiveBiscuit() {
  const T = 0.0105;
  return { parts: [{ name: 'cookie', mat: 'digestive', geo: pose(cookie(20, 0.05, T, 0.4, 0.05), { ty: T * 0.45 }) }], mats: { digestive: { tex: 'digestive', rough: 0.9 } }, tex: { digestive: digestiveTexture() } };
}

// ============================================================ chocolate cake
const A = 0.96, RAD = 0.1, H = 0.062; // slice angle (a bit under 60 deg so six fit round a plate with gaps), radius, height

// layered cut face: glaze on top, sponge and cream bands
function layersTexture() {
  const W = 256, Ht = 256, img = new Img(W, Ht);
  const SPONGE = [0.2, 0.1, 0.06], CREAM = [0.5, 0.33, 0.22], GLAZE = [0.09, 0.05, 0.04];
  // band edges as fractions of height, from the top
  const bands = [[0, 0.07, GLAZE], [0.07, 0.3, SPONGE], [0.3, 0.37, CREAM], [0.37, 0.6, SPONGE], [0.6, 0.67, CREAM], [0.67, 0.9, SPONGE], [0.9, 0.96, CREAM], [0.96, 1.0, SPONGE]];
  for (let y = 0; y < Ht; y++) for (let x = 0; x < W; x++) {
    const v = y / Ht + (fbm(x / 18, 3, 121) - 0.5) * 0.012, n = fbm(x / 4, y / 4, 123), n2 = fbm(x / 1.6, y / 1.6, 125);
    const b = bands.find((q) => v >= q[0] && v < q[1]) || bands[bands.length - 1];
    let c = b[2];
    if (b[2] === SPONGE) c = shade(c, 0.78 + n * 0.55 + (n2 > 0.74 ? 0.35 : 0)); // crumb
    else if (b[2] === CREAM) c = shade(c, 0.9 + n * 0.25);
    else c = shade(c, 0.9 + n * 0.3);
    img.set(x, y, c, 1);
  }
  return img.png();
}

function pushTri(g, a, b, c, uvs) { const o = g.n; for (const p of [a, b, c]) g.p.push(...p); g.uv.push(...uvs); g.i.push(o, o + 1, o + 2); }
function pushQuad(g, a, b, c, d, uv) { const o = g.n; for (const p of [a, b, c, d]) g.p.push(...p); g.uv.push(...uv); g.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }

// one slice: apex at the origin, opening towards +z, standing on y = 0
function slice() {
  const N = 16, rim = (k, y) => { const th = -A / 2 + (A * k) / N; return [RAD * Math.sin(th), y, RAD * Math.cos(th)]; };
  const shell = new Geo();
  for (let k = 0; k < N; k++) {
    pushTri(shell, [0, H, 0], rim(k, H), rim(k + 1, H), [0, 0, 0, 0, 0, 0]);
    pushQuad(shell, rim(k, 0), rim(k + 1, 0), rim(k + 1, H), rim(k, H), [0, 0, 0, 0, 0, 0, 0, 0]);
    pushTri(shell, [0, 0, 0], rim(k + 1, 0), rim(k, 0), [0, 0, 0, 0, 0, 0]);
  }
  orient(shell, 0, H / 2, RAD * 0.5);
  const cuts = [];
  for (const end of [0, N]) {
    const g = new Geo();
    const e0 = rim(end, 0), e1 = rim(end, H);
    pushQuad(g, [0, 0, 0], e0, e1, [0, H, 0], [0, 1, 1, 1, 1, 0, 0, 0]);
    orient(g, 0, H / 2, RAD * 0.5);
    cuts.push(g);
  }
  return { shell, cuts };
}
function rosette(scale) {
  const pts = [[0, 0], [0.012, 0], [0.0135, 0.004], [0.0105, 0.0075], [0.0122, 0.011], [0.0088, 0.0145], [0.0094, 0.018], [0.0048, 0.0205], [0, 0.0225]].map(([r, y]) => [r * scale, y * scale]);
  const g = latheRaw(pts, 20);
  for (let k = 0; k < g.p.length; k += 3) { const a = Math.atan2(g.p[k], g.p[k + 2]), y = g.p[k + 1]; const w = 1 + 0.07 * Math.sin(a * 7 + y * 500); g.p[k] *= w; g.p[k + 2] *= w; } // piped ridges
  return g;
}
function disc(r, t) { return latheRaw([[0, -t / 2], [r, -t / 2], [r * 1.02, 0], [r, t / 2], [0, t / 2]], 36); }

function chocolateCake() {
  const parts = [];
  // ONE slice: apex on the origin, opening towards +z, standing on y = 0.
  // gen_plated_glb.js arranges six of them in a ring on a plate.
  const slices = [{ yaw: 0, tx: 0, tz: 0 }];
  slices.forEach((s, i) => {
    const place = (g, extra = {}) => pose(g, { tx: s.tx, tz: s.tz, yaw: s.yaw, ...extra });
    const sl = slice();
    parts.push({ name: `unit${i + 1}_shell`, mat: 'ganache', geo: place(sl.shell) });
    sl.cuts.forEach((c, j) => parts.push({ name: `unit${i + 1}_cut${j + 1}`, mat: 'layers', geo: place(c) }));
    // decoration sits near the wide end of the top, in the slice's own frame
    const around = (x, y, z, g, o = {}) => {
      // rotate a local offset by the slice yaw
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
      const lx = x * cy + z * sy, lz = -x * sy + z * cy;
      return pose(g, { tx: s.tx + lx, tz: s.tz + lz, ty: y, yaw: s.yaw + (o.yaw || 0), rx: o.rx || 0, rz: o.rz || 0 });
    };
    parts.push({ name: `unit${i + 1}_rosette1`, mat: 'ganache', geo: around(0, H, RAD * 0.64, rosette(1)) });
    parts.push({ name: `unit${i + 1}_rosette2`, mat: 'ganache', geo: around(0, H, RAD * 0.36, rosette(0.8)) });
    // two white chocolate discs leaning on the rosettes
    const dr = 0.029, tilt = 0.95;
    const dy = H + dr * Math.sin(tilt) * 0.92;
    parts.push({ name: `unit${i + 1}_disc1`, mat: 'white', geo: around(-0.013, dy, RAD * 0.58, disc(dr, 0.0032), { rx: tilt, rz: 0.12, yaw: 0.0 }) });
  });
  return {
    parts,
    mats: {
      ganache: { color: [0.16, 0.09, 0.06], rough: 0.28 },
      layers: { tex: 'layers', rough: 0.7 },
      white: { color: [0.93, 0.9, 0.82], rough: 0.4 },
    },
    tex: { layers: layersTexture() },
  };
}

// ============================================================ write
const MODELS = { oat_cookie: oatCookie, digestive_biscuit: digestiveBiscuit, chocolate_cake_slice: chocolateCake };
const KEEP_ORIGIN = new Set(['chocolate_cake_slice']); // apex must stay on the origin
for (const [name, make] of Object.entries(MODELS)) {
  const m = make();
  if (!KEEP_ORIGIN.has(name)) ground(m.parts);
  const b = bounds(m.parts);
  console.log(name, 'size w/h/d =', b.w, b.h, b.d);
  writeGlb(path.join(OUT, name + '.glb'), name, m.parts, m.mats, m.tex);
}
