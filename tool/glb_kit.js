// Shared helpers for the bakery GLB generators: PNG painting, noise, lathe/grid geometry, glTF writer.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const PI = Math.PI;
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
function normals(g, weld = false) {
  const n = new Float64Array(g.p.length);
  for (let t = 0; t < g.i.length; t += 3) {
    const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
    const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  if (weld) { // vertices at the same position (lathe seams) share one smoothed normal
    const key = (k) => Math.round(g.p[k] * 1e6) + ',' + Math.round(g.p[k + 1] * 1e6) + ',' + Math.round(g.p[k + 2] * 1e6), sum = new Map();
    for (let k = 0; k < n.length; k += 3) { const q = key(k), a = sum.get(q) || [0, 0, 0]; a[0] += n[k]; a[1] += n[k + 1]; a[2] += n[k + 2]; sum.set(q, a); }
    for (let k = 0; k < n.length; k += 3) { const a = sum.get(key(k)); n[k] = a[0]; n[k + 1] = a[1]; n[k + 2] = a[2]; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
  return n;
}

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
// parts: [{name, mat, geo}], MATS: {name:{tex?,color?,rough,metal}}, TEX: {name: pngBuffer}
function writeGlb(file, rootName, parts, MATS, TEX) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [], images = [], textures = [];
  let offset = 0;
  const push = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; const v = { buffer: 0, byteOffset: offset, byteLength: buf.length }; if (target) v.target = target; bufferViews.push(v); chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad; return bufferViews.length - 1; };
  const texIndex = {};
  for (const [name, buf] of Object.entries(TEX)) { images.push({ bufferView: push(buf), mimeType: 'image/png' }); textures.push({ sampler: 0, source: images.length - 1 }); texIndex[name] = textures.length - 1; }
  const matIndex = {};
  for (const [name, m] of Object.entries(MATS)) {
    const pbr = { baseColorFactor: m.color ? [...m.color, 1] : [1, 1, 1, 1], metallicFactor: m.metal || 0, roughnessFactor: m.rough };
    if (m.tex) pbr.baseColorTexture = { index: texIndex[m.tex] };
    materials.push({ name, pbrMetallicRoughness: pbr }); matIndex[name] = materials.length - 1;
  }
  const kids = [];
  for (const part of parts) {
    const g = part.geo, nrm = normals(g, part.smooth), pos = Float32Array.from(g.p), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let k = 0; k < pos.length; k += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], pos[k + c]); max[c] = Math.max(max[c], pos[k + c]); }
    const big = g.n > 65535;
    const vp = push(Buffer.from(pos.buffer), 34962), vn = push(Buffer.from(Float32Array.from(nrm).buffer), 34962), vt = push(Buffer.from(Float32Array.from(g.uv).buffer), 34962), vi = push(Buffer.from((big ? Uint32Array : Uint16Array).from(g.i).buffer), 34963);
    const a = accessors.length;
    accessors.push({ bufferView: vp, componentType: 5126, count: g.n, type: 'VEC3', min, max }, { bufferView: vn, componentType: 5126, count: g.n, type: 'VEC3' }, { bufferView: vt, componentType: 5126, count: g.n, type: 'VEC2' }, { bufferView: vi, componentType: big ? 5125 : 5123, count: g.i.length, type: 'SCALAR' });
    meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: matIndex[part.mat] }] });
    nodes.push({ name: part.name, mesh: meshes.length - 1 }); kids.push(nodes.length);
  }
  const json = { asset: { version: '2.0', generator: 'tool/glb_kit.js' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: rootName, children: kids }, ...nodes], meshes, materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews, buffers: [{ byteLength: offset }] };
  let jb = Buffer.from(JSON.stringify(json)); jb = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), total = 12 + 8 + jb.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.write('glTF', 0, 'ascii'); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4, 'ascii');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([h, jh, jb, bh, bin]));
  console.log('wrote', path.relative(process.cwd(), file), total, 'bytes,', parts.length, 'parts');
}


// Reads a GLB made by these tools back into parts: [{name, geo, mat:{color,rough,metal,tex:Buffer|null}}]
function readGlbParts(file) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const binStart = 20 + jl + 8, bin = b.subarray(binStart);
  const view = (i) => { const v = json.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  const acc = (i, Arr) => { const a = json.accessors[i], comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], v = json.bufferViews[a.bufferView], raw = view(a.bufferView); return new Arr(raw.buffer.slice(raw.byteOffset + (a.byteOffset || 0), raw.byteOffset + (a.byteOffset || 0) + a.count * comps * Arr.BYTES_PER_ELEMENT)); };
  const parts = [];
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    const prim = json.meshes[node.mesh].primitives[0], g = new Geo();
    g.p = Array.from(acc(prim.attributes.POSITION, Float32Array));
    g.uv = prim.attributes.TEXCOORD_0 !== undefined ? Array.from(acc(prim.attributes.TEXCOORD_0, Float32Array)) : new Array((g.p.length / 3) * 2).fill(0);
    const ia = json.accessors[prim.indices];
    g.i = Array.from(acc(prim.indices, ia.componentType === 5125 ? Uint32Array : Uint16Array));
    const m = json.materials[prim.material], pbr = m.pbrMetallicRoughness || {};
    const mat = { color: (pbr.baseColorFactor || [1, 1, 1, 1]).slice(0, 3), rough: pbr.roughnessFactor ?? 0.8, metal: pbr.metallicFactor || 0, tex: null, key: m.name };
    if (pbr.baseColorTexture) mat.tex = Buffer.from(view(json.images[json.textures[pbr.baseColorTexture.index].source].bufferView));
    parts.push({ name: node.name, geo: g, mat });
  }
  return parts;
}
// Writes parts whose mat is an inline {color,rough,metal,tex} object (as readGlbParts returns) or a name in MATS.
function writeParts(file, rootName, parts) {
  const MATS = {}, TEX = {}, out = [];
  for (const p of parts) {
    const key = p.matKey || (p.mat.key + '|' + (p.mat.tex ? p.mat.tex.length + ':' + p.mat.tex.subarray(20, 60).toString('hex') : '') + '|' + p.mat.color.join(','));
    if (!MATS[key]) {
      const entry = { rough: p.mat.rough, metal: p.mat.metal };
      if (p.mat.tex) { TEX[key] = p.mat.tex; entry.tex = key; entry.color = [1, 1, 1]; } else entry.color = p.mat.color;
      MATS[key] = entry;
    }
    out.push({ name: p.name, mat: key, geo: p.geo, smooth: p.smooth });
  }
  // glTF material names must be usable keys; shorten them
  const names = Object.keys(MATS), M = {}, T = {}, map = {};
  names.forEach((k, i) => { map[k] = 'm' + i; M['m' + i] = MATS[k]; if (TEX[k]) { T['m' + i] = TEX[k]; M['m' + i].tex = 'm' + i; } });
  writeGlb(file, rootName, out.map((o) => ({ ...o, mat: map[o.mat] })), M, T);
}
function cloneGeo(g) { const c = new Geo(); c.p = g.p.slice(); c.uv = g.uv.slice(); c.i = g.i.slice(); return c; }

module.exports = { readGlbParts, writeParts, cloneGeo, fs, path, PI, encodePng, hash, vnoise, fbm, wnoise, Img, mix, shade, Geo, gridSurface, latheRaw, orient, normals, pose, writeGlb };
