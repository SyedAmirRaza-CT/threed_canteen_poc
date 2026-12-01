// Generates the single-item bakery models and the shared plate into
// assets/models/parts/ (generator input; the plated displays are built from
// them by tool/gen_plated_glb.js):
//   plate.glb          cream plate with a brown rim (also used under every display)
//   puff_pastry.glb    product3: one round flaky puff pastry
//   nankhatai.glb      product4: one round butter cookie, cracked pale dome
//   choc_donut.glb     product5: ring donut with dark chocolate glaze and sprinkles
//   walnut_brownie.glb product6: one square brownie topped with walnut pieces
//
// Built procedurally from the reference photos (360 px, too small to scan):
// shapes measured by eye, surface detail painted into embedded PNG textures.
// Units are metres, base on y = 0, centred on x/z. Run: node tool/gen_bakery_units_glb.js
const K = require('./glb_kit.js');
const { path, PI, hash, fbm, vnoise, wnoise, Img, mix, shade, Geo, latheRaw, pose, writeGlb } = K;

const OUT = path.join(__dirname, '..', 'assets', 'models', 'parts');
const R = (i, k, s = 0) => hash(i, k, 131 + s);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// orient every triangle away from a per-triangle inside point
function orientBy(g, inside) {
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (g.p[a] + g.p[b] + g.p[c]) / 3, my = (g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3, mz = (g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3;
    const [cx, cy, cz] = inside(mx, my, mz);
    if (nx * (mx - cx) + ny * (my - cy) + nz * (mz - cz) < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; }
  }
  return g;
}
function grid(nu, nv, fn) { // fn(u,v) -> [x,y,z,uu,vv]
  const g = new Geo();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = fn(i / nu, j / nv); g.p.push(r[0], r[1], r[2]); g.uv.push(r[3], r[4]); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; g.i.push(a, c, b, b, c, d); }
  return g;
}
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// small six-sided capsule-ish prism along `axis`, centred on c
function prism(c, axis, len, rad) {
  const g = new Geo(), ax = norm3(axis), up = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm3(cross(ax, up)), v = cross(ax, u), S = 6;
  for (const s of [-1, 1]) for (let k = 0; k < S; k++) { const w = (k / S) * PI * 2; g.p.push(c[0] + ax[0] * s * len / 2 + (u[0] * Math.cos(w) + v[0] * Math.sin(w)) * rad, c[1] + ax[1] * s * len / 2 + (u[1] * Math.cos(w) + v[1] * Math.sin(w)) * rad, c[2] + ax[2] * s * len / 2 + (u[2] * Math.cos(w) + v[2] * Math.sin(w)) * rad); g.uv.push(0, 0); }
  for (let k = 0; k < S; k++) { const a = k, b = (k + 1) % S, c2 = S + k, d = S + ((k + 1) % S); g.i.push(a, c2, b, b, c2, d); }
  for (let k = 1; k < S - 1; k++) { g.i.push(0, k + 1, k, S, S + k, S + k + 1); }
  return orientBy(g, () => c);
}

// ============================================================ plate
function plateTexture() {
  const W = 256, H = 256, img = new Img(W, H), BASE = [0.9, 0.84, 0.72], RIM = [0.7, 0.36, 0.15];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H;
    // the lathe maps u around and v along the profile, so noise on the flat centre and underside would show as spokes: keep those plain
    const plain = v < 0.2 || v > 0.78;
    let c = shade(BASE, plain ? 0.97 : 0.96 + fbm(x / 8, y / 8, 31) * 0.08);
    const b = Math.max(0, 1 - Math.abs(v - 0.495) / 0.14);
    if (b > 0) c = mix(c, RIM, Math.min(1, b * 2.2));
    img.set(x, y, c, 1);
  }
  for (let i = 0; i < 260; i++) img.ellipse(R(i, 5, 90) * W, (0.64 + R(i, 6, 90) * 0.14) * H, 0.6 + R(i, 7, 90), 0.6 + R(i, 7, 90), [0.45, 0.31, 0.2], 0.65, 0);
  return img.png();
}
function plate() {
  return { parts: [{ name: 'plate', mat: 'plate', geo: latheRaw([[0, 0], [0.085, 0], [0.125, 0.018], [0.13, 0.03], [0.126, 0.0325], [0.12, 0.029], [0.105, 0.0125], [0, 0.0125]], 72) }], mats: { plate: { tex: 'plate', rough: 0.35 } }, tex: { plate: plateTexture() } };
}

// ============================================================ walnut brownie
const BHX = 0.031, BHY = 0.0135, BHZ = 0.031, BR = 0.0035;
function brownieTop() {
  const W = 512, H = 512, img = new Img(W, H), BASE = [0.34, 0.19, 0.11], LIGHT = [0.5, 0.32, 0.2];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = fbm(x / 16, y / 16, 141), n2 = fbm(x / 3, y / 3, 143);
    let c = mix(BASE, LIGHT, clamp((n - 0.38) * 2, 0, 1) * 0.7);
    if (n2 > 0.72) c = shade(c, 0.7);
    img.set(x, y, shade(c, 0.9 + n2 * 0.2), 1);
  }
  const NUT = [[0.84, 0.64, 0.38], [0.92, 0.8, 0.58], [0.82, 0.47, 0.14], [0.7, 0.5, 0.3]];
  for (let i = 0; i < 46; i++) { // walnut pieces: clusters of small irregular blobs
    const cx = (0.1 + R(i, 1) * 0.8) * W, cy = (0.1 + R(i, 2) * 0.8) * H, col = NUT[Math.floor(R(i, 3) * NUT.length)], s = 0.7 + R(i, 4) * 0.9;
    for (let k = 0; k < 4; k++) img.ellipse(cx + (R(i, 10 + k) - 0.5) * 22 * s, cy + (R(i, 20 + k) - 0.5) * 18 * s, (9 + R(i, 30 + k) * 10) * s, (7 + R(i, 40 + k) * 8) * s, shade(col, 0.88 + R(i, 50 + k) * 0.25), 0.97, R(i, 60 + k) * PI);
  }
  for (let i = 0; i < 160; i++) img.ellipse(R(i, 71) * W, R(i, 72) * H, 2 + R(i, 73) * 3, 1.5 + R(i, 74) * 2, [0.88, 0.8, 0.66], 0.6, R(i, 75) * PI); // crumbs
  return img.png();
}
function brownieSide() {
  const W = 256, H = 128, img = new Img(W, H), BASE = [0.2, 0.13, 0.1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = fbm(x / 6, y / 6, 151), n2 = fbm(x / 1.8, y / 1.8, 153);
    let c = shade(BASE, 0.8 + n * 0.7 + (n2 > 0.76 ? 0.3 : 0));
    const top = smooth(0.0, 0.14, 1 - y / H); // slight lighter lip under the top
    c = mix(c, [0.36, 0.22, 0.14], top * 0.5);
    img.set(x, y, c, 1);
  }
  for (let i = 0; i < 90; i++) img.ellipse(R(i, 81) * W, (0.15 + R(i, 82) * 0.8) * H, 2 + R(i, 83) * 4, 1.5 + R(i, 84) * 3, [0.04, 0.025, 0.02], 0.9, R(i, 85) * PI); // air pockets
  return img.png();
}
function brownie() {
  // rounded box from six cube-faces (shared edge vertices, so it is watertight)
  const N = 22, faces = [];
  const spec = [[1, 1], [1, -1], [0, 1], [0, -1], [2, 1], [2, -1]]; // [axis, sign]
  for (const [axis, sign] of spec) {
    const g = grid(N, N, (u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1, q = [0, 0, 0], o = [(axis + 1) % 3, (axis + 2) % 3];
      q[axis] = sign; q[o[0]] = a; q[o[1]] = b;
      const d = norm3(q), core = [q[0] * (BHX - BR), q[1] * (BHY - BR), q[2] * (BHZ - BR)];
      let p = [core[0] + d[0] * BR, core[1] + d[1] * BR, core[2] + d[2] * BR];
      const x = p[0], y = p[1], z = p[2];
      const tp = smooth(0.0, 0.1, 1 - Math.max(Math.abs(a), Math.abs(b))); // no displacement on the shared edges
      if (axis === 1 && sign === 1) p[1] += tp * (fbm(x * 220 + 3, z * 220, 161) - 0.5) * 0.0016 + tp * (fbm(x * 70, z * 70 + 5, 163) - 0.5) * 0.0018; // lumpy top
      else if (axis !== 1) p[axis] += tp * sign * ((fbm(x * 260 + z * 260, y * 400, 165) - 0.62) * 0.0014); // pitted sides
      // uv: top planar, sides u along the wall, v up the wall
      const uu = axis === 1 ? x / 0.07 + 0.5 : (axis === 0 ? z : x) / 0.07 + 0.5, vv = axis === 1 ? z / 0.07 + 0.5 : 1 - (y + BHY) / (2 * BHY);
      return [p[0], p[1] + BHY, p[2], uu, vv];
    });
    orientBy(g, () => [0, BHY, 0]);
    faces.push(g);
  }
  const parts = [{ name: 'top', mat: 'top', geo: faces[0] }];
  faces.slice(1).forEach((g, i) => parts.push({ name: 'side' + i, mat: 'side', geo: g }));
  return { parts, mats: { top: { tex: 'top', rough: 0.75 }, side: { tex: 'side', rough: 0.95 } }, tex: { top: brownieTop(), side: brownieSide() } };
}

// ============================================================ chocolate donut
const DC = 0.0345, DA = 0.0175, DB = 0.0165; // tube centre radius, horizontal / vertical semi axes
const dPt = (phi, t, kA = 1, kB = 1) => [(DC + DA * kA * Math.cos(t)) * Math.sin(phi), DB + DB * kB * Math.sin(t), (DC + DA * kA * Math.cos(t)) * Math.cos(phi)];
function doughTexture() {
  const W = 256, H = 256, img = new Img(W, H), GOLD = [0.9, 0.66, 0.34], TOAST = [0.78, 0.5, 0.22], PALE = [0.97, 0.84, 0.58];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H, n = fbm(x / 6, y / 6, 171), under = smooth(0.55, 0.8, v) * (1 - smooth(0.8, 0.95, v)); // v 0.75 = underside
    let c = mix(GOLD, TOAST, clamp((n - 0.4) * 2, 0, 1) * 0.5 + under * 0.25);
    const pale = Math.max(smooth(0.9, 1.0, v), 1 - smooth(0.0, 0.1, v)) * 0.9; // pale frying line around the outer equator
    c = mix(c, PALE, pale);
    img.set(x, y, shade(c, 0.93 + fbm(x / 2, y / 2, 173) * 0.14), 1);
  }
  return img.png();
}
function donut() {
  const dough = latheRaw(Array.from({ length: 41 }, (_, k) => { const t = (k / 40) * PI * 2 - PI / 2; return [DC + DA * Math.cos(t), DB + DB * Math.sin(t)]; }), 64);
  // lathe uv: v along the profile (t from -pi/2): remap so v=0.75 is the underside like the texture expects
  for (let k = 0; k < dough.uv.length; k += 2) { dough.uv[k + 1] = (dough.uv[k + 1] + 0.25) % 1; }
  orientBy(dough, (x, y, z) => { const f = Math.hypot(x, z) || 1; return [(x / f) * DC, DB, (z / f) * DC]; });
  const inside = (x, y, z) => { const f = Math.hypot(x, z) || 1; return [(x / f) * DC, DB, (z / f) * DC]; };
  // glaze: a thin inflated cap over the top, wavy where it ends
  const NU = 72, NV = 18;
  const glazeEnds = (phi) => { const n = vnoise(Math.cos(phi) * 2.2 + 4, Math.sin(phi) * 2.2, 181), m = vnoise(Math.cos(phi) * 3 + 9, Math.sin(phi) * 3 + 2, 183); return [0.1 - n * 0.32, PI - 0.1 + m * 0.3]; };
  const glaze = grid(NU, NV, (u, v) => {
    const phi = u * PI * 2, [t0, t1] = glazeEnds(phi), t = t0 + (t1 - t0) * v, k = 1 + 0.06 * Math.pow(Math.sin(PI * v), 0.7), p = dPt(phi, t, k * 1.02, k * 1.1);
    return [p[0], p[1], p[2], 0, 0];
  });
  orientBy(glaze, inside);
  const parts = [{ name: 'dough', mat: 'dough', geo: dough }, { name: 'glaze', mat: 'glaze', geo: glaze }];
  // sprinkles lying on the glaze
  const COLS = { white: [0.96, 0.96, 0.94], yellow: [0.98, 0.82, 0.2], orange: [0.97, 0.5, 0.12], red: [0.85, 0.13, 0.15], green: [0.25, 0.7, 0.3], blue: [0.2, 0.45, 0.85], pink: [0.95, 0.5, 0.7] };
  const names = Object.keys(COLS), groups = {};
  for (const c of names) groups[c] = [];
  for (let i = 0; i < 70; i++) {
    const phi = R(i, 1) * PI * 2, [t0, t1] = glazeEnds(phi), v = 0.12 + R(i, 2) * 0.76, t = t0 + (t1 - t0) * v, k = 1 + 0.06 * Math.pow(Math.sin(PI * v), 0.7);
    const P = dPt(phi, t, k * 1.02, k * 1.1);
    if (Math.hypot(P[0], P[2]) < 0.0235) continue; // keep the hole clear
    const rd = [Math.sin(phi), 0, Math.cos(phi)], ar = [Math.cos(phi), 0, -Math.sin(phi)];
    const dr = -DA * Math.sin(t), dy = DB * Math.cos(t), tl = Math.hypot(dr, dy), Tn = [rd[0] * dr / tl, dy / tl, rd[2] * dr / tl], Nn = norm3([rd[0] * dy / tl, -dr / tl, rd[2] * dy / tl]);
    const th = R(i, 3) * PI, axis = [Tn[0] * Math.cos(th) + ar[0] * Math.sin(th), Tn[1] * Math.cos(th) + ar[1] * Math.sin(th), Tn[2] * Math.cos(th) + ar[2] * Math.sin(th)];
    const c = [P[0] + Nn[0] * 0.0009, P[1] + Nn[1] * 0.0009, P[2] + Nn[2] * 0.0009];
    groups[names[Math.floor(R(i, 4) * names.length)]].push(prism(c, axis, 0.0046 + R(i, 5) * 0.0012, 0.0011));
  }
  const mats = { dough: { tex: 'dough', rough: 0.85 }, glaze: { color: [0.2, 0.1, 0.065], rough: 0.25 } };
  for (const c of names) {
    if (!groups[c].length) continue;
    const m = new Geo();
    for (const g of groups[c]) { const o = m.n; m.p.push(...g.p); m.uv.push(...g.uv); for (const x of g.i) m.i.push(x + o); }
    parts.push({ name: 'sprinkle_' + c, mat: 'sp_' + c, geo: m });
    mats['sp_' + c] = { color: COLS[c], rough: 0.4 };
  }
  return { parts, mats, tex: { dough: doughTexture() } };
}

// ============================================================ puff pastry
const PR_ = 0.05, PH = 0.034, PL = 8;
function pastryProfile() {
  const pts = [[0, 0], [0.04, 0], [0.0465, 0.0025]], y0 = 0.0025, y1 = PH - 0.006, S = 64;
  for (let k = 0; k <= S; k++) { const y = y0 + (y1 - y0) * (k / S); pts.push([0.0478 + 0.0034 * Math.pow(Math.abs(Math.sin((k / S) * PL * PI)), 0.55), y]); }
  pts.push([0.0498, PH - 0.0035], [0.0486, PH - 0.0012], [0.046, PH], [0.036, PH + 0.0012], [0.018, PH + 0.0032], [0, PH + 0.0038]);
  return pts;
}
function pastryTexture(sideFrac) {
  const W = 512, H = 512, img = new Img(W, H), RIM = [0.78, 0.46, 0.15], MID = [0.95, 0.73, 0.38], CEN = [0.98, 0.86, 0.58], DARK = [0.5, 0.27, 0.09];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H, n = wnoise(x / 10, y / 10, 51, 191), n2 = wnoise(x / 3, y / 3, 170, 193);
    let c;
    if (v < sideFrac) { // layered side
      const t = v / sideFrac, band = Math.abs(Math.sin(t * PL * PI)), crack = smooth(0.78, 0.98, 1 - band);
      c = mix(mix(MID, RIM, n * 0.9), DARK, crack * 0.75);
      c = shade(c, 0.88 + n2 * 0.25 + (1 - band) * 0.1);
    } else { // top: browner towards the rim, pale golden glaze in the middle
      const t = (v - sideFrac) / (1 - sideFrac), streak = wnoise(x / 3, t * 8, 170, 195);
      c = mix(RIM, mix(MID, CEN, smooth(0.5, 1, t)), smooth(0.08, 0.5, t));
      c = mix(c, DARK, smooth(0.62, 0.8, streak) * 0.1 * smooth(0.05, 0.4, t));
      c = shade(c, 0.93 + n2 * 0.16);
      if (n > 0.66) c = mix(c, [1, 0.93, 0.7], 0.3 * smooth(0.3, 0.7, t)); // blisters
    }
    img.set(x, y, c, 1);
  }
  return img.png();
}
function puffPastry() {
  const pts = pastryProfile();
  let total = 0; const cum = [0];
  for (let k = 1; k < pts.length; k++) { total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); cum.push(total); }
  const sideIdx = 3 + 64, sideFrac = cum[sideIdx] / total;
  const g = latheRaw(pts, 72);
  const L = pts.length;
  for (let k = 0; k < g.uv.length / 2; k++) g.uv[k * 2 + 1] = cum[k % L] / total;
  for (let k = 0; k < g.p.length; k += 3) {
    const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], r = Math.hypot(x, z) || 1e-6, ang = Math.atan2(x, z);
    const out = 1 + (vnoise(Math.cos(ang) * 1.5 + 11, Math.sin(ang) * 1.5, 201) - 0.5) * 0.09 + (fbm(Math.cos(ang) * 6, y * 300, 203) - 0.5) * 0.04 * smooth(0.002, 0.012, y);
    g.p[k] = x * out; g.p[k + 2] = z * out;
    if (y > PH - 0.002) g.p[k + 1] += (fbm(x * 130 + 3, z * 130, 205) - 0.5) * 0.0024 * smooth(0.004, 0.03, PR_ - r + 0.002); // blistered top
  }
  orientBy(g, (x, y, z) => [0, PH / 2, 0]);
  return { parts: [{ name: 'pastry', mat: 'pastry', geo: g }], mats: { pastry: { tex: 'pastry', rough: 0.55 } }, tex: { pastry: pastryTexture(sideFrac) } };
}

// ============================================================ nankhatai
const NTOP = 0.07;
function nankhataiTexture() {
  const W = 256, H = 256, img = new Img(W, H), HALF = 0.028 / NTOP, BASE = [0.96, 0.84, 0.55], EDGE = [0.88, 0.66, 0.34], CRACK = [0.76, 0.52, 0.26];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(1.4, Math.hypot(x / W - 0.5, y / H - 0.5) / HALF), n = fbm(x / 9, y / 9, 211), n2 = fbm(x / 2.4, y / 2.4, 213);
    let c = mix(BASE, [0.9, 0.72, 0.42], clamp((n - 0.42) * 1.6, 0, 1) * 0.55);
    c = mix(c, EDGE, smooth(0.7, 1.05, d));
    img.set(x, y, shade(c, 0.93 + n2 * 0.14), 1);
  }
  for (let i = 0; i < 9; i++) { // jagged cracks running outwards
    let ang = R(i, 1) * PI * 2, rr = HALF * W * (0.05 + R(i, 2) * 0.25), x = W / 2 + Math.cos(ang) * rr, y = H / 2 + Math.sin(ang) * rr;
    for (let k = 0; k < 26; k++) { img.ellipse(x, y, 1.5, 1.1, CRACK, 0.75, ang); x += Math.cos(ang) * 2.6; y += Math.sin(ang) * 2.6; ang += (fbm(k / 4, i, 7) - 0.5) * 1.2; if (Math.hypot(x - W / 2, y - H / 2) > HALF * W * 0.98) break; }
  }
  for (let i = 0; i < 160; i++) { const a = R(i, 21) * PI * 2, r = Math.sqrt(R(i, 22)) * HALF * W * 0.95; img.ellipse(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, 1 + R(i, 23) * 1.4, 0.8 + R(i, 24), shade(CRACK, 0.9), 0.55, 0); }
  return img.png();
}
function nankhatai() {
  const pts = [[0, 0], [0.02, 0], [0.0262, 0.003], [0.0275, 0.008], [0.0255, 0.0145], [0.019, 0.0195], [0.0095, 0.0222], [0, 0.0232]];
  const g = latheRaw(pts, 48);
  for (let k = 0; k < g.p.length; k += 3) {
    const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], r = Math.hypot(x, z) || 1e-6, ang = Math.atan2(x, z);
    const out = 1 + (vnoise(Math.cos(ang) * 1.8 + 5, Math.sin(ang) * 1.8, 221) - 0.5) * 0.1, bump = (fbm(x * 300, z * 300, 223) - 0.5) * 0.0016 * smooth(0.002, 0.01, y);
    g.p[k] = x * out + (x / r) * bump; g.p[k + 1] = y + bump; g.p[k + 2] = z * out + (z / r) * bump;
  }
  for (let k = 0; k < g.p.length / 3; k++) { g.uv[k * 2] = g.p[k * 3] / NTOP + 0.5; g.uv[k * 2 + 1] = g.p[k * 3 + 2] / NTOP + 0.5; }
  orientBy(g, () => [0, 0.01, 0]);
  return { parts: [{ name: 'cookie', mat: 'cookie', geo: g }], mats: { cookie: { tex: 'cookie', rough: 0.9 } }, tex: { cookie: nankhataiTexture() } };
}

// ============================================================ write
function ground(parts) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.geo.p[k + c]); mx[c] = Math.max(mx[c], p.geo.p[k + c]); }
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) { p.geo.p[k] -= (mn[0] + mx[0]) / 2; p.geo.p[k + 1] -= mn[1]; p.geo.p[k + 2] -= (mn[2] + mx[2]) / 2; }
  return mx.map((v, i) => +(v - mn[i]).toFixed(4));
}
const MODELS = { plate, walnut_brownie: brownie, choc_donut: donut, puff_pastry: puffPastry, nankhatai };
for (const [name, make] of Object.entries(MODELS)) {
  const m = make();
  const size = name === 'plate' ? null : ground(m.parts);
  if (size) console.log(name, 'size', size.join(' x '));
  for (const p of m.parts) if (['plate', 'dough', 'glaze', 'pastry', 'cookie'].includes(p.name)) p.smooth = true;
  writeGlb(path.join(OUT, name + '.glb'), name, m.parts, m.mats, m.tex);
}
