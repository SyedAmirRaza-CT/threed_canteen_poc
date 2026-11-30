// Software preview of a GLB (orthographic, z-buffered, back faces culled the way
// the game does it, so gaps show up as see-through holes). Writes a PNG with
// several views side by side.
// Run:  node tool/preview_glb.js assets/models/cake_slices.glb out.png [bgGrey]
const fs = require('fs');
const zlib = require('zlib');

// ---- PNG decode (8-bit RGB/RGBA, non-interlaced) and encode
function inflatePng(buf) {
  let o = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), data = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : 3, stride = w * bpp, px = new Uint8Array(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[x] = v & 255;
    }
    for (let x = 0; x < w; x++) { px[(y * w + x) * 4] = line[x * bpp]; px[(y * w + x) * 4 + 1] = line[x * bpp + 1]; px[(y * w + x) * 4 + 2] = line[x * bpp + 2]; px[(y * w + x) * 4 + 3] = bpp === 4 ? line[x * 4 + 3] : 255; }
    prev = line;
  }
  return { w, h, px };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function encodePng(w, h, px) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) { raw[y * (1 + w * 4)] = 0; Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---- GLB read
function load(file) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + jl)), bin = b.subarray(20 + jl + 8);
  const acc = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], A = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType], s = (v.byteOffset || 0) + (a.byteOffset || 0); return new A(bin.buffer.slice(bin.byteOffset + s, bin.byteOffset + s + a.count * n * A.BYTES_PER_ELEMENT)); };
  const images = (json.images || []).map((im) => { const v = json.bufferViews[im.bufferView]; return inflatePng(Buffer.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength))); });
  const prims = [];
  for (const m of json.meshes) for (const p of m.primitives) {
    const mat = json.materials[p.material], pbr = mat.pbrMetallicRoughness, tex = pbr.baseColorTexture ? images[json.textures[pbr.baseColorTexture.index].source] : null;
    prims.push({ pos: acc(p.attributes.POSITION), nrm: acc(p.attributes.NORMAL), uv: p.attributes.TEXCOORD_0 !== undefined ? acc(p.attributes.TEXCOORD_0) : null, idx: acc(p.indices), color: pbr.baseColorFactor.slice(0, 3), tex });
  }
  return prims;
}

function render(prims, W, H, yaw, pitch, bg) {
  // bounds
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < p.pos.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.pos[i + c]); mx[c] = Math.max(mx[c], p.pos[i + c]); }
  const ctr = mn.map((v, i) => (v + mx[i]) / 2), size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) * 1.15;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // camera space: x right, y up, z towards the viewer
  const toCam = (x, y, z) => { x -= ctr[0]; y -= ctr[1]; z -= ctr[2]; const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp; return [x1, y2, z2]; };
  const img = new Uint8Array(W * H * 4), zb = new Float32Array(W * H).fill(-1e9);
  for (let i = 0; i < W * H; i++) { img[i * 4] = img[i * 4 + 1] = img[i * 4 + 2] = bg; img[i * 4 + 3] = 255; }
  const sc = W / size, L = [-0.35, 0.8, 0.5], ll = Math.hypot(...L);
  for (const p of prims) {
    const v = []; for (let i = 0; i < p.pos.length / 3; i++) v.push(toCam(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]));
    const nr = []; for (let i = 0; i < p.nrm.length / 3; i++) { const n = p.nrm; const x = n[i * 3], y = n[i * 3 + 1], z = n[i * 3 + 2]; const x1 = x * cy - z * sy, z1 = x * sy + z * cy; nr.push([x1, y * cp - z1 * sp, y * sp + z1 * cp]); }
    for (let t = 0; t < p.idx.length; t += 3) {
      const ia = p.idx[t], ib = p.idx[t + 1], ic = p.idx[t + 2], A = v[ia], B = v[ib], C = v[ic];
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (area <= 0) continue; // back-face culling (CCW in view = front)
      const px = (q) => [W / 2 + q[0] * sc, H / 2 - q[1] * sc];
      const a = px(A), b = px(B), c = px(C);
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(den) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const l1 = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / den, l2 = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const z = l1 * A[2] + l2 * B[2] + l3 * C[2];
        if (z <= zb[y * W + x]) continue;
        zb[y * W + x] = z;
        let col = p.color;
        if (p.tex && p.uv) { const u = l1 * p.uv[ia * 2] + l2 * p.uv[ib * 2] + l3 * p.uv[ic * 2], vv = l1 * p.uv[ia * 2 + 1] + l2 * p.uv[ib * 2 + 1] + l3 * p.uv[ic * 2 + 1]; const tx = ((Math.floor(u * p.tex.w) % p.tex.w) + p.tex.w) % p.tex.w, ty = ((Math.floor(vv * p.tex.h) % p.tex.h) + p.tex.h) % p.tex.h, o = (ty * p.tex.w + tx) * 4; col = [p.tex.px[o] / 255 * p.color[0], p.tex.px[o + 1] / 255 * p.color[1], p.tex.px[o + 2] / 255 * p.color[2]]; }
        const nx = l1 * nr[ia][0] + l2 * nr[ib][0] + l3 * nr[ic][0], ny = l1 * nr[ia][1] + l2 * nr[ib][1] + l3 * nr[ic][1], nz = l1 * nr[ia][2] + l2 * nr[ib][2] + l3 * nr[ic][2], nl = Math.hypot(nx, ny, nz) || 1;
        const lam = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / (nl * ll)), k = 0.42 + 0.7 * lam;
        const o2 = (y * W + x) * 4; img[o2] = Math.min(255, col[0] * k * 255); img[o2 + 1] = Math.min(255, col[1] * k * 255); img[o2 + 2] = Math.min(255, col[2] * k * 255);
      }
    }
  }
  return img;
}

const [file, out, bgArg] = process.argv.slice(2);
// optional: node tool/preview_glb.js file out.png bg size yaw pitch  (one large view)
const prims = load(file), bg = Number(bgArg || 60), S = Number(process.argv[5] || 360);
const views = process.argv[6] !== undefined ? [[Number(process.argv[6]), Number(process.argv[7] || 0.25)]] : [[0, 0.25], [Math.PI / 2, 0.25], [Math.PI, 0.25], [0, 1.45], [0.7, 0.5]]; // front, side, back, top, three-quarter
const sheet = new Uint8Array(S * views.length * S * 4);
views.forEach(([yaw, pitch], vi) => { const im = render(prims, S, S, yaw, pitch, bg); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) sheet[(y * S * views.length + vi * S + x) * 4 + c] = im[(y * S + x) * 4 + c]; });
fs.writeFileSync(out, encodePng(S * views.length, S, sheet));
console.log('wrote', out);
