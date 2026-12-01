// Generates assets/models/showcase/oatmeal_cookies.glb from the reference photos in
// D:WORKSPACEproductImagesproduct16 (24 turntable frames of a heap of oatmeal
// and dark chocolate chunk cookies: rough, golden brown, two stacked in the middle).
//
// Built procedurally (the photos are 360 px, far too small to scan): six lumpy
// cookies posed in a heap, with the oat flecks, chocolate chunks and cracks
// painted into one embedded PNG texture. Units are metres, base on y = 0.
// Run:  node tool/gen_cookies_glb.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const PI = Math.PI;

// ---------------------------------------------------------------- PNG + painting
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function encodePng(w, h, px) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) { raw[y * (1 + w * 4)] = 0; Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, s = 0) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s = 0) { return 0.5 * vnoise(x, y, s) + 0.3 * vnoise(x * 2.1, y * 2.1, s + 1) + 0.2 * vnoise(x * 4.3, y * 4.3, s + 2); }
// noise that repeats every `period` cells horizontally (so a texture wraps around a lathe seamlessly)
function wnoise(x, y, period, s = 0) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const m = (k) => ((k % period) + period) % period; const a = hash(m(xi), yi, s), b = hash(m(xi + 1), yi, s), c = hash(m(xi), yi + 1, s), d = hash(m(xi + 1), yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
class Img {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint8Array(w * h * 4); }
  get(x, y) { const o = (((y + this.h) % this.h) * this.w + ((x + this.w) % this.w)) * 4; return [this.px[o] / 255, this.px[o + 1] / 255, this.px[o + 2] / 255]; }
  set(x, y, c, a = 1) { x = ((x % this.w) + this.w) % this.w; if (y < 0 || y >= this.h) return; const o = (y * this.w + x) * 4, p = this.px; for (let k = 0; k < 3; k++) p[o + k] = Math.round(Math.max(0, Math.min(1, p[o + 3] ? p[o + k] / 255 * (1 - a) + c[k] * a : c[k])) * 255); p[o + 3] = 255; }
  ellipse(cx, cy, rx, ry, c, a = 1, rot = 0) { const cs = Math.cos(rot), sn = Math.sin(rot), R = Math.ceil(Math.max(rx, ry)) + 1; for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) { const dx = x + 0.5 - cx, dy = y + 0.5 - cy, ux = (dx * cs + dy * sn) / rx, uy = (-dx * sn + dy * cs) / ry, d = Math.hypot(ux, uy); if (d <= 1) this.set(x, y, c, a * Math.min(1, (1 - d) * Math.max(rx, ry) * 0.8 + 0.25)); } }
  png() { return encodePng(this.w, this.h, this.px); }
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------------------------------------------------------------- geometry
class Geo { constructor() { this.p = []; this.uv = []; this.i = []; } get n() { return this.p.length / 3; } }
function gridSurface(nu, nv, fn) {
  const g = new Geo();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = fn(i / nu, j / nv); g.p.push(r[0], r[1], r[2]); g.uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; g.i.push(a, b, c, b, d, c); }
  return g;
}
function latheRaw(pts, seg) {
  const g = new Geo(), L = pts.length;
  for (let i = 0; i <= seg; i++) { const phi = (i / seg) * PI * 2, s = Math.sin(phi), c = Math.cos(phi); for (let j = 0; j < L; j++) { g.p.push(pts[j][0] * s, pts[j][1], pts[j][0] * c); g.uv.push(i / seg, j / (L - 1)); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < L - 1; j++) { const base = j + i * L, a = base, b = base + L, c = base + L + 1, d = base + 1; g.i.push(a, b, d, c, d, b); }
  return g;
}
function orient(g, cx, cy, cz) {
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (g.p[a] + g.p[b] + g.p[c]) / 3 - cx, my = (g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3 - cy, mz = (g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; }
  }
  return g;
}
function normals(g) {
  const n = new Float64Array(g.p.length);
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
  return n;
}

// ---------------------------------------------------------------- cookies
const TOPS = 0.12; // metres covered by the texture (a cookie is about 0.095 wide)
function cookieTexture() {
  const W = 512, H = 512, img = new Img(W, H), HALF = 0.0475 / TOPS;
  const BASE = [0.79, 0.57, 0.33], DARK = [0.56, 0.36, 0.17], PALE = [0.93, 0.81, 0.58], CHOC = [0.2, 0.11, 0.07];
  const R = (i, k) => hash(i, k, 71);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(1.3, Math.hypot(x / W - 0.5, y / H - 0.5) / HALF), n = fbm(x / 14, y / 14, 61), n2 = fbm(x / 3, y / 3, 63);
    let c = mix(BASE, DARK, Math.max(0, Math.min(0.8, (n - 0.35) * 1.6)));
    if (d > 0.8) c = mix(c, DARK, Math.min(1, (d - 0.8) * 3)); // toasted edge
    img.set(x, y, shade(c, 0.9 + n2 * 0.22), 1);
  }
  const spot = (i, k, rmax) => { const a = R(i, k) * PI * 2, r = Math.sqrt(R(i, k + 1)) * rmax * HALF; return [(0.5 + Math.cos(a) * r) * W, (0.5 + Math.sin(a) * r) * H]; };
  for (let i = 0; i < 1300; i++) { const [x, y] = spot(i, 1, 0.99); img.ellipse(x, y, 2 + R(i, 3) * 3.2, 1.2 + R(i, 4) * 1.8, mix(PALE, BASE, R(i, 5) * 0.55), 0.85, R(i, 6) * PI); } // rolled oats
  for (let i = 0; i < 7; i++) { const [x, y] = spot(i, 21, 0.8); img.ellipse(x, y, 9 + R(i, 23) * 6, 7 + R(i, 24) * 5, mix(PALE, [1, 0.92, 0.7], 0.5), 0.92, R(i, 25) * PI); } // pale chunks (nuts / white chocolate)
  for (let i = 0; i < 20; i++) { // dark chocolate chunks, irregular
    const [x, y] = spot(i, 41, 0.82), s = 0.8 + R(i, 43) * 0.7;
    for (let k = 0; k < 3; k++) img.ellipse(x + (R(i, 45 + k) - 0.5) * 9, y + (R(i, 49 + k) - 0.5) * 9, (6 + R(i, 53 + k) * 5) * s, (5 + R(i, 57 + k) * 4) * s, shade(CHOC, 0.85 + R(i, 61 + k) * 0.4), 0.97, R(i, 65 + k) * PI);
    img.ellipse(x - 2, y - 2, 3 * s, 2 * s, [0.5, 0.35, 0.25], 0.35, 0.6); // glossy glint
  }
  for (let i = 0; i < 16; i++) { // thin cracks
    let [x, y] = spot(i, 81, 0.85), ang = R(i, 83) * PI * 2;
    for (let k = 0; k < 26; k++) { img.ellipse(x, y, 1.4, 1.0, shade(DARK, 0.7), 0.55, ang); x += Math.cos(ang) * 2.4; y += Math.sin(ang) * 2.4; ang += (fbm(k / 5, i, 7) - 0.5) * 0.9; }
  }
  return img.png();
}

// one cookie centred on the origin: a thick rounded disc with a lumpy baked surface and a wobbly outline
function cookie(seed) {
  const pts = [[0, -0.0085], [0.036, -0.0085], [0.044, -0.006], [0.0475, -0.001], [0.0472, 0.003], [0.043, 0.0075], [0.034, 0.0098], [0.02, 0.0105], [0, 0.0108]];
  const g = latheRaw(pts, 56);
  for (let k = 0; k < g.p.length; k += 3) {
    let x = g.p[k], y = g.p[k + 1], z = g.p[k + 2];
    const r = Math.hypot(x, z) || 1e-6, ang = Math.atan2(x, z);
    const bump = (fbm(x * 260 + seed * 7, z * 260 + seed * 3, 51) - 0.5) * 0.0022 + (fbm(x * 80 + seed, z * 80 - seed, 53) - 0.5) * 0.0034;
    const outline = 1 + (vnoise(Math.cos(ang) * 1.6 + seed * 5, Math.sin(ang) * 1.6 + seed, 55) - 0.5) * 0.14;
    y += bump * Math.min(1, Math.abs(y) / 0.008);
    const dr = bump * 0.8 * (r / 0.047) + (outline - 1) * r;
    g.p[k] = x + (x / r) * dr; g.p[k + 1] = y; g.p[k + 2] = z + (z / r) * dr;
  }
  for (let k = 0; k < g.p.length / 3; k++) { g.uv[k * 2] = g.p[k * 3] / TOPS + 0.5; g.uv[k * 2 + 1] = g.p[k * 3 + 2] / TOPS + 0.5; } // flat top-down mapping
  return g;
}
// rotate about X, then Z, then Y (yaw), then move
function pose(g, { tx = 0, ty = 0, tz = 0, rx = 0, rz = 0, yaw = 0 }) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (let k = 0; k < g.p.length; k += 3) {
    let x = g.p[k], y = g.p[k + 1], z = g.p[k + 2];
    let y1 = y * cx - z * sx, z1 = y * sx + z * cx; y = y1; z = z1;
    let x2 = x * cz - y * sz, y2 = x * sz + y * cz; x = x2; y = y2;
    const x3 = x * cy + z * sy, z3 = -x * sy + z * cy;
    g.p[k] = x3 + tx; g.p[k + 1] = y + ty; g.p[k + 2] = z3 + tz;
  }
  return g;
}
// a heap: three on the table, two stacked in the middle, one leaning at the back and one on its edge at the right
const POSES = [
  { tx: -0.056, ty: 0.012, tz: 0.022, rz: 0.1, yaw: 0.4 },
  { tx: 0.054, ty: 0.026, tz: 0.05, rz: -0.38, yaw: -0.3 },
  { tx: 0.0, ty: 0.045, tz: -0.052, rx: -1.0, yaw: 0.2 },
  { tx: 0.0, ty: 0.03, tz: 0.0, rz: 0.06, yaw: 1.0 },
  { tx: 0.004, ty: 0.0495, tz: 0.003, rz: -0.05, yaw: 2.0 },
  { tx: 0.092, ty: 0.047, tz: -0.005, rz: 1.2, yaw: 0.5 },
];
const MATS = { cookie: { tex: 'cookie', rough: 0.92, metal: 0 } };
const TEX = { cookie: cookieTexture() };
const parts = POSES.map((p, i) => ({ name: 'cookie' + (i + 1), mat: 'cookie', geo: pose(cookie(i + 1), p) }));

// ---------------------------------------------------------------- glTF writer
function writeGlb(file) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [], images = [], textures = [];
  let offset = 0;
  const push = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; const v = { buffer: 0, byteOffset: offset, byteLength: buf.length }; if (target) v.target = target; bufferViews.push(v); chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad; return bufferViews.length - 1; };
  const texIndex = {};
  for (const [name, buf] of Object.entries(TEX)) { images.push({ bufferView: push(buf), mimeType: 'image/png' }); textures.push({ sampler: 0, source: images.length - 1 }); texIndex[name] = textures.length - 1; }
  const matIndex = {};
  for (const [name, m] of Object.entries(MATS)) { materials.push({ name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: texIndex[m.tex] }, metallicFactor: m.metal, roughnessFactor: m.rough } }); matIndex[name] = materials.length - 1; }
  const kids = [];
  for (const part of parts) {
    const g = part.geo, nrm = normals(g), pos = Float32Array.from(g.p), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let k = 0; k < pos.length; k += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], pos[k + c]); max[c] = Math.max(max[c], pos[k + c]); }
    const big = g.n > 65535;
    const vp = push(Buffer.from(pos.buffer), 34962), vn = push(Buffer.from(Float32Array.from(nrm).buffer), 34962), vt = push(Buffer.from(Float32Array.from(g.uv).buffer), 34962), vi = push(Buffer.from((big ? Uint32Array : Uint16Array).from(g.i).buffer), 34963);
    const a = accessors.length;
    accessors.push({ bufferView: vp, componentType: 5126, count: g.n, type: 'VEC3', min, max }, { bufferView: vn, componentType: 5126, count: g.n, type: 'VEC3' }, { bufferView: vt, componentType: 5126, count: g.n, type: 'VEC2' }, { bufferView: vi, componentType: big ? 5125 : 5123, count: g.i.length, type: 'SCALAR' });
    meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: matIndex[part.mat] }] });
    nodes.push({ name: part.name, mesh: meshes.length - 1 }); kids.push(nodes.length);
  }
  const json = { asset: { version: '2.0', generator: 'tool/gen_cookies_glb.js' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'oatmeal_cookies', children: kids }, ...nodes], meshes, materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews, buffers: [{ byteLength: offset }] };
  let jb = Buffer.from(JSON.stringify(json)); jb = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), total = 12 + 8 + jb.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.write('glTF', 0, 'ascii'); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4, 'ascii');
  fs.writeFileSync(file, Buffer.concat([h, jh, jb, bh, bin]));
  console.log('wrote', path.relative(process.cwd(), file), total, 'bytes,', parts.length, 'parts');
}
writeGlb(path.join(__dirname, '..', 'assets', 'models', 'showcase', 'oatmeal_cookies.glb'));
const dbg = path.join(__dirname, '..', 'build', 'cookie_textures');
try { fs.mkdirSync(dbg, { recursive: true }); for (const [n, b] of Object.entries(TEX)) fs.writeFileSync(path.join(dbg, n + '.png'), b); } catch (e) { /* optional */ }
