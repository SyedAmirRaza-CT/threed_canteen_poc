// Shared geometry helpers (three.js-style primitives with matching UV layout), used by the model generators.
const PI = Math.PI;
// ---------------------------------------------------------------- geometry
class Geo { constructor() { this.p = []; this.uv = []; this.i = []; } get n() { return this.p.length / 3; } }

function buildPlane(g, u, v, w, udir, vdir, width, height, depth, gx, gy) {
  const off = g.n, sw = width / gx, sh = height / gy, wh = width / 2, hh = height / 2, dh = depth / 2;
  const gx1 = gx + 1;
  for (let iy = 0; iy <= gy; iy++) {
    const y = iy * sh - hh;
    for (let ix = 0; ix <= gx; ix++) {
      const x = ix * sw - wh;
      const vec = [0, 0, 0];
      vec[u] = x * udir; vec[v] = y * vdir; vec[w] = dh;
      g.p.push(...vec);
      g.uv.push(ix / gx, 1 - iy / gy);
    }
  }
  for (let iy = 0; iy < gy; iy++) for (let ix = 0; ix < gx; ix++) {
    const a = off + ix + gx1 * iy, b = off + ix + gx1 * (iy + 1), c = off + (ix + 1) + gx1 * (iy + 1), d = off + (ix + 1) + gx1 * iy;
    g.i.push(a, b, d, b, c, d);
  }
}
function box(w, h, d, ws = 1, hs = 1, ds = 1) {
  const g = new Geo();
  buildPlane(g, 2, 1, 0, -1, -1, d, h, w, ds, hs);
  buildPlane(g, 2, 1, 0, 1, -1, d, h, -w, ds, hs);
  buildPlane(g, 0, 2, 1, 1, 1, w, d, h, ws, ds);
  buildPlane(g, 0, 2, 1, 1, -1, w, d, -h, ws, ds);
  buildPlane(g, 0, 1, 2, 1, -1, w, h, d, ws, hs);
  buildPlane(g, 0, 1, 2, -1, -1, w, h, -d, ws, hs);
  return g;
}
function plane(w, h) {
  const g = new Geo();
  g.p.push(-w / 2, h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, -h / 2, 0);
  g.uv.push(0, 1, 1, 1, 0, 0, 1, 0);
  g.i.push(0, 2, 1, 2, 3, 1);
  return g;
}
function cyl(rt, rb, h, seg = 14, hs = 1, open = false) {
  const g = new Geo();
  const grid = [];
  for (let y = 0; y <= hs; y++) {
    const row = [], v = y / hs, r = v * (rb - rt) + rt;
    for (let x = 0; x <= seg; x++) {
      const u = x / seg, th = u * Math.PI * 2;
      row.push(g.n);
      g.p.push(r * Math.sin(th), -v * h + h / 2, r * Math.cos(th));
      g.uv.push(u, 1 - v);
    }
    grid.push(row);
  }
  for (let x = 0; x < seg; x++) for (let y = 0; y < hs; y++) {
    const a = grid[y][x], b = grid[y + 1][x], c = grid[y + 1][x + 1], d = grid[y][x + 1];
    if (rt > 0 || y !== 0) g.i.push(a, b, d);
    if (rb > 0 || y !== hs - 1) g.i.push(b, c, d);
  }
  if (!open) for (const top of [true, false]) {
    const r = top ? rt : rb;
    if (r <= 0) continue;
    const sign = top ? 1 : -1, y = (h / 2) * sign, start = g.n;
    g.p.push(0, y, 0); g.uv.push(0.5, 0.5);
    for (let x = 0; x <= seg; x++) {
      const th = (x / seg) * Math.PI * 2;
      g.p.push(r * Math.sin(th), y, r * Math.cos(th));
      g.uv.push(Math.cos(th) * 0.5 + 0.5, Math.sin(th) * 0.5 * sign + 0.5);
    }
    for (let x = 1; x <= seg; x++) {
      if (top) g.i.push(start + x, start + x + 1, start);
      else g.i.push(start + x + 1, start + x, start);
    }
  }
  return g;
}
function sphere(r, seg = 14) {
  const ws = seg, hs = Math.floor(seg / 2) + 2, g = new Geo(), grid = [];
  for (let iy = 0; iy <= hs; iy++) {
    const row = [], v = iy / hs;
    for (let ix = 0; ix <= ws; ix++) {
      const u = ix / ws, phi = u * Math.PI * 2, th = v * Math.PI;
      row.push(g.n);
      g.p.push(-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th), r * Math.sin(phi) * Math.sin(th));
      g.uv.push(u, 1 - v);
    }
    grid.push(row);
  }
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
    const a = grid[iy][ix + 1], b = grid[iy][ix], c = grid[iy + 1][ix], d = grid[iy + 1][ix + 1];
    if (iy !== 0) g.i.push(a, b, d);
    if (iy !== hs - 1) g.i.push(b, c, d);
  }
  return g;
}
function torus(R, tube, rs, ts, arc = Math.PI * 2) {
  const g = new Geo();
  for (let j = 0; j <= rs; j++) for (let i = 0; i <= ts; i++) {
    const u = (i / ts) * arc, v = (j / rs) * Math.PI * 2;
    g.p.push((R + tube * Math.cos(v)) * Math.cos(u), (R + tube * Math.cos(v)) * Math.sin(u), tube * Math.sin(v));
    g.uv.push(i / ts, j / rs);
  }
  for (let j = 1; j <= rs; j++) for (let i = 1; i <= ts; i++) {
    const a = (ts + 1) * j + i - 1, b = (ts + 1) * (j - 1) + i - 1, c = (ts + 1) * (j - 1) + i, d = (ts + 1) * j + i;
    g.i.push(a, b, d, b, c, d);
  }
  // a partial arc is an open tube: close both ends with a flat cap
  if (arc < Math.PI * 2 - 1e-6) for (const end of [0, 1]) {
    const u = end * arc, base = g.n, out = end ? 1 : -1, tx = -Math.sin(u) * out, ty = Math.cos(u) * out;
    g.p.push(R * Math.cos(u), R * Math.sin(u), 0); g.uv.push(end, 0.5);
    for (let j = 0; j <= rs; j++) { const v = (j / rs) * Math.PI * 2; g.p.push((R + tube * Math.cos(v)) * Math.cos(u), (R + tube * Math.cos(v)) * Math.sin(u), tube * Math.sin(v)); g.uv.push(end, j / rs); }
    for (let j = 0; j < rs; j++) {
      let a = base, b = base + 1 + j, c = base + 2 + j;
      const ux = g.p[b * 3] - g.p[a * 3], uy = g.p[b * 3 + 1] - g.p[a * 3 + 1], uz = g.p[b * 3 + 2] - g.p[a * 3 + 2];
      const vx = g.p[c * 3] - g.p[a * 3], vy = g.p[c * 3 + 1] - g.p[a * 3 + 1], vz = g.p[c * 3 + 2] - g.p[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
      if (nx * tx + ny * ty < 0) { const k = b; b = c; c = k; }
      g.i.push(a, b, c);
    }
  }
  return g;
}
function lathe(h, rf, n = 28, seg = 28) {
  const pts = [[0, -h / 2]]; // exact poles so the ends are closed points, not tiny holes
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([Math.max(rf(t), 0.0005), -h / 2 + t * h]); }
  pts.push([0, h / 2]);
  const g = new Geo(), L = pts.length;
  for (let i = 0; i <= seg; i++) {
    const phi = (i / seg) * Math.PI * 2, s = Math.sin(phi), c = Math.cos(phi);
    for (let j = 0; j < L; j++) { g.p.push(pts[j][0] * s, pts[j][1], pts[j][0] * c); g.uv.push(i / seg, j / (L - 1)); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < L - 1; j++) {
    const base = j + i * L, a = base, b = base + L, c = base + L + 1, d = base + 1;
    g.i.push(a, b, d, c, d, b);
  }
  return g;
}
// in-place vertex transforms (baked, like three's rotateX etc.)
function rotX(g, a) { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < g.p.length; k += 3) { const y = g.p[k + 1], z = g.p[k + 2]; g.p[k + 1] = y * c - z * s; g.p[k + 2] = y * s + z * c; } return g; }
function rotY(g, a) { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < g.p.length; k += 3) { const x = g.p[k], z = g.p[k + 2]; g.p[k] = x * c + z * s; g.p[k + 2] = -x * s + z * c; } return g; }
function rotZ(g, a) { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < g.p.length; k += 3) { const x = g.p[k], y = g.p[k + 1]; g.p[k] = x * c - y * s; g.p[k + 1] = x * s + y * c; } return g; }
function move(g, x, y, z) { for (let k = 0; k < g.p.length; k += 3) { g.p[k] += x; g.p[k + 1] += y; g.p[k + 2] += z; } return g; }
function deform(g, f) { for (let k = 0; k < g.p.length; k += 3) { const v = f(g.p[k], g.p[k + 1], g.p[k + 2]); g.p[k] = v[0]; g.p[k + 1] = v[1]; g.p[k + 2] = v[2]; } return g; }

function normals(g) {
  const nrm = new Float64Array(g.p.length);
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2];
    const vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { nrm[k] += nx; nrm[k + 1] += ny; nrm[k + 2] += nz; }
  }
  for (let k = 0; k < nrm.length; k += 3) {
    const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1;
    nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l;
  }
  return nrm;
}


module.exports = { PI, Geo, box, plane, cyl, sphere, torus, lathe, rotX, rotY, rotZ, move, deform, normals };
