// Generates the café environment as separate GLB files in assets/models/, so each
// piece can be edited or swapped on its own. Modelled from the reference photo of
// the real hall: warm oak herringbone floor, cream ceiling with recessed
// downlights, an AC cassette and black linear LED bars, opal-globe and brass
// pendants, pale botanical wallpaper, windows with sheer curtains, mustard
// leather booth sofas, round oak tables, small square tables, deep green chairs
// and a blue 19 L water dispenser.
//
//   floor_herringbone, ceiling, wallpaper_wall, window, curtain, booth_sofa,
//   table_round, table_square, chair_green, pendant_globe, pendant_cone,
//   linear_light, water_dispenser
//
// Built procedurally (one photo cannot be scanned): shapes are measured by eye,
// surface patterns are painted into embedded PNG textures. Units are metres.
// Run:  node tool/gen_environment_glb.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PI, Geo, box, plane, cyl, sphere, lathe, rotX, rotY, rotZ, move, normals } = require('./geo_kit.js');

const OUT = path.join(__dirname, '..', 'assets', 'models');

// ======================================================== PNG + painting
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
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
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// a tileable image: drawing wraps around both edges
class Tile {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint8Array(w * h * 4); }
  set(x, y, c, a = 1) {
    x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h;
    const o = (y * this.w + x) * 4, p = this.px;
    for (let k = 0; k < 3; k++) p[o + k] = Math.round(Math.max(0, Math.min(1, p[o + 3] ? p[o + k] / 255 * (1 - a) + c[k] * a : c[k])) * 255);
    p[o + 3] = 255;
  }
  ellipse(cx, cy, rx, ry, c, a = 1, rot = 0) {
    const cs = Math.cos(rot), sn = Math.sin(rot), R = Math.ceil(Math.max(rx, ry)) + 1;
    for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, ux = (dx * cs + dy * sn) / rx, uy = (-dx * sn + dy * cs) / ry, d = Math.hypot(ux, uy);
      if (d <= 1) this.set(x, y, c, a * Math.min(1, (1 - d) * Math.max(rx, ry) * 0.9 + 0.3));
    }
  }
  line(x0, y0, x1, y1, r, c, a = 1) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5) + 1; for (let i = 0; i <= n; i++) this.ellipse(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, r, c, a); }
  png() { return encodePng(this.w, this.h, this.px); }
}

// ---- herringbone parquet: planks w x 4w, tile = 8w x 8w (w = 8 cm, so the tile is 64 cm)
const PARQUET_TILE = 0.64;
function herringboneTexture() {
  const N = 1024, k = N / 512, w = N / 8, L = 4 * w, img = new Tile(N, N); // k keeps the grain scale the same at 1024 px
  const planks = [];
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const ox = (i * 5 + j * 1) * w, oy = (i * -3 + j * 1) * w; // lattice vectors e1 = (5,-3)w, e2 = (1,1)w
    planks.push({ x: ox, y: oy, wx: L, hy: w, id: i * 31 + j * 17, vert: false });
    planks.push({ x: ox + L, y: oy + w - L, wx: w, hy: L, id: i * 31 + j * 17 + 5, vert: true });
  }
  const BASE = [0.70, 0.47, 0.26];
  for (const p of planks) {
    const tone = 0.86 + hash(p.id, 3, 1) * 0.26, warm = (hash(p.id, 4, 1) - 0.5) * 0.06;
    const col = [BASE[0] * tone + warm, BASE[1] * tone, BASE[2] * tone - warm * 0.6];
    for (let y = Math.floor(p.y); y < Math.ceil(p.y + p.hy); y++) for (let x = Math.floor(p.x); x < Math.ceil(p.x + p.wx); x++) {
      const gap = x < p.x + k || y < p.y + k || x >= p.x + p.wx - k || y >= p.y + p.hy - k;
      if (gap) { img.set(x, y, [0.36, 0.23, 0.13], 1); continue; }
      const along = p.vert ? y : x, across = p.vert ? x : y; // grain runs along the plank
      const grain = fbm(along / (60 * k) + p.id, across / (2.2 * k), 5), fine = fbm(along / (9 * k) + p.id, across / (1.2 * k), 9);
      img.set(x, y, shade(col, 0.88 + grain * 0.2 + (fine - 0.5) * 0.08), 1);
    }
  }
  return img.png();
}

// ---- botanical wallpaper: pale sage leaves on off-white, tile = 90 cm
const WALLPAPER_TILE = 0.9;
function wallpaperTexture() {
  const N = 1024, k = N / 512, img = new Tile(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) img.set(x, y, shade([0xF4/255, 0xE3/255, 0xC6/255], 0.985 + fbm(x / (40 * k), y / (40 * k), 3) * 0.03), 1);
  const LEAF = [0xAB/255, 0xA7/255, 0x82/255]; // #ABA782
const GREENS = [LEAF, shade(LEAF, 0.9), mix(LEAF, [1, 1, 1], 0.18), shade(LEAF, 0.8)];
  const R = (i, k) => hash(i, k, 91);
  for (let i = 0; i < 56; i++) {
    const cx = R(i, 1) * N, cy = R(i, 2) * N, ang = R(i, 3) * PI * 2, len = (40 + R(i, 4) * 60) * k, wid = (12 + R(i, 5) * 16) * k, col = GREENS[i % GREENS.length];
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let k = 0; k < 2; k++) img.ellipse(cx + ca * len * (k ? 0.35 : 0), cy + sa * len * (k ? 0.35 : 0), len * (k ? 0.55 : 0.75), wid * (k ? 0.7 : 1), shade(col, k ? 0.94 : 1), 0.92, ang);
    img.line(cx - ca * len * 0.7, cy - sa * len * 0.7, cx + ca * len * 0.8, cy + sa * len * 0.8, 0.9 * k, shade(col, 0.82), 0.8); // midrib
    for (let v = -3; v <= 3; v++) { if (!v) continue; const t = v / 4; const bx = cx + ca * len * t * 0.8, by = cy + sa * len * t * 0.8, sg = v > 0 ? 1 : -1; img.line(bx, by, bx - sa * wid * 0.7 * sg + ca * 6 * k, by + ca * wid * 0.7 * sg + sa * 6 * k, 0.6 * k, shade(col, 0.86), 0.55); img.line(bx, by, bx + sa * wid * 0.7 * sg + ca * 6 * k, by - ca * wid * 0.7 * sg + sa * 6 * k, 0.6 * k, shade(col, 0.86), 0.55); }
  }
  return img.png();
}

// ======================================================== materials
const MATS = {};
const hexc = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
function mat(name, color, o = {}) { MATS[name] = { color: Array.isArray(color) ? color : hexc(color), rough: o.rough ?? 0.7, metal: o.metal ?? 0, alpha: o.alpha ?? 1, emissive: o.emissive ?? null, tex: o.tex ?? null, double: !!o.double }; return name; }
mat('oak', 0xBD8E58, { rough: 0.55 });                                   // swapped by the app for the store's oak
mat('ceiling', [0.95, 0.93, 0.89], { rough: 0.95 });
mat('wallWhite', [0.95, 0.94, 0.9], { rough: 0.9 });
mat('floor', [1, 1, 1], { rough: 0.45, tex: 'herringbone' });
mat('wallpaper', [1, 1, 1], { rough: 0.85, tex: 'wallpaper' });
mat('black', [0.08, 0.085, 0.09], { rough: 0.45, metal: 0.4 });
mat('iron', [0.12, 0.12, 0.13], { rough: 0.4, metal: 0.6 });
mat('brass', [0.78, 0.6, 0.27], { rough: 0.3, metal: 0.85 });
mat('white', [0.95, 0.95, 0.93], { rough: 0.6 });
mat('mustard', [0.82, 0.57, 0.16], { rough: 0.55 });
mat('mustardLight', [0.9, 0.68, 0.28], { rough: 0.5 });
mat('green', [0.1, 0.29, 0.21], { rough: 0.75 });
const sRGB = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255);
const lin = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
mat('sofaPlain', lin(sRGB(0x864711)), { rough: 0.45 });   // #864711
mat('sofaV', [1, 1, 1], { rough: 0.45, tex: 'sofaV' });
mat('sofaH', [1, 1, 1], { rough: 0.45, tex: 'sofaH' });
mat('sofaSeam', lin(shade(sRGB(0x864711), 0.7)), { rough: 0.6 });
mat('footSteel', [0.74, 0.75, 0.77], { rough: 0.35, metal: 0.9 });
mat('acCream', [0.93, 0.9, 0.8], { rough: 0.5 });
mat('acCreamLight', [0.96, 0.94, 0.86], { rough: 0.45 });
mat('acDark', [0.12, 0.1, 0.09], { rough: 0.8 });
mat('velvet', [1, 1, 1], { rough: 0.92, tex: 'velvet' });
mat('velvetQuilt', [1, 1, 1], { rough: 0.92, tex: 'quilt' });
mat('piping', [33 / 255, 36 / 255, 20 / 255], { rough: 0.85 }); // #212414, same as the chair fabric
mat('legBlack', [0.04, 0.04, 0.045], { rough: 0.22, metal: 0.35 });
mat('brassCap', [0.86, 0.66, 0.2], { rough: 0.22, metal: 1 });
mat('laminate', [0.86, 0.76, 0.6], { rough: 0.5 });
mat('glow', [0, 0, 0], { rough: 1, emissive: [1, 0.96, 0.88] });         // lamps: this is the mesh named 'bulb'
mat('daylight', [0, 0, 0], { rough: 1, emissive: [0.9, 0.95, 1] });
mat('glass', [0.72, 0.86, 0.92], { rough: 0.1, alpha: 0.16 });
mat('curtain', [0.97, 0.95, 0.9], { rough: 0.95, alpha: 0.72, double: true });
mat('blue', [0.22, 0.48, 0.85], { rough: 0.2, alpha: 0.85 });
mat('vent', [0.18, 0.19, 0.2], { rough: 0.6 });
// ---- upholstered tub chair (reference photo): a tall shell back that wraps round into low arms, vertical
// channel quilting with diamond tufts at the bottom, piped edges, tapered black legs with brass caps
const CH = { A: 0.285, B: 0.265, T: 0.055, E: 0.72, PHI: PI * 0.72, Y0: 0.31 };
const chShellH = (phi) => 0.62 + 0.30 * Math.pow(Math.max(0, Math.cos(phi * 0.9)), 2);                 // wall height at angle phi (0 = back centre)
const chPath = (phi, a, b) => { const sn = Math.sin(phi), cs = Math.cos(phi); return [a * Math.sign(sn) * Math.pow(Math.abs(sn), CH.E), -b * Math.sign(cs) * Math.pow(Math.abs(cs), CH.E)]; };
const CH_LINES = [-3, -2, -1, 0, 1, 2, 3].map((k) => k * 0.34);
function chGroove(phi, v) { // 0..1: where the quilting seams are (shared by the geometry and the texture)
  let g = 0;
  for (const p of CH_LINES) g += Math.exp(-Math.pow((phi - p) / 0.04, 2));
  if (v < 0.6) { const f = Math.min(1, (0.6 - v) / 0.15), d = (0.6 - v) * 0.9; for (let k = -3; k <= 2; k++) { const c = (k + 0.5) * 0.34; g += f * 0.8 * (Math.exp(-Math.pow((phi - c - d) / 0.035, 2)) + Math.exp(-Math.pow((phi - c + d) / 0.035, 2))); } }
  return Math.min(1, g);
}
const TEAL = [33 / 255, 36 / 255, 20 / 255]; // chair fabric: exactly #212414
function velvetTexture() { const N = 256, img = new Tile(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = fbm(x / 7, y / 7, 21), f = fbm(x / 1.6, y / 1.6, 23); img.set(x, y, shade(TEAL, 0.97 + n * 0.06 + (f - 0.5) * 0.03), 1); } return img.png(); }
function quiltTexture() {
  const W = 1024, H = 512, img = new Tile(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const phi = -CH.PHI + (2 * CH.PHI * x) / W, v = 1 - y / H, g = chGroove(phi, v), n = fbm(x / 9, y / 9, 25), f = fbm(x / 1.8, y / 1.8, 27);
    img.set(x, y, shade(mix(TEAL, shade(TEAL, 0.45), Math.min(0.85, g * 0.9)), 0.97 + n * 0.06 + (f - 0.5) * 0.03), 1);
  }
  return img.png();
}
// ---- sofa leather: exactly #FFEFA2, with channel seams painted where the geometry has its valleys
const SOFA_BACK = sRGB(0x93581D); // backrest front
const SOFA_BODY = sRGB(0x864711); // seat, base and the back of the backrest
function leatherTexture(cols, rows, SOFA) { // seams at u = k / cols (vertical lines) and v = k / rows (horizontal lines)
  const W = 512, H = 512, img = new Tile(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img.set(x, y, shade(SOFA, 0.985 + fbm(x / 5, y / 5, 41) * 0.025 + (fbm(x / 1.5, y / 1.5, 43) - 0.5) * 0.015), 1);
  for (let k = 1; k < cols; k++) { const x = Math.round((k * W) / cols); for (let y = 0; y < H; y++) { for (let dx = -1; dx <= 1; dx++) img.set(x + dx, y, shade(SOFA, 0.72), 0.95 - Math.abs(dx) * 0.4); if (y % 8 < 4) { img.ellipse(x - 5, y, 1.2, 0.9, shade(SOFA, 0.6), 0.8); img.ellipse(x + 5, y, 1.2, 0.9, shade(SOFA, 0.6), 0.8); } } }
  for (let k = 1; k < rows; k++) { const y = Math.round((k * H) / rows); for (let x = 0; x < W; x++) { for (let dy = -1; dy <= 1; dy++) img.set(x, y + dy, shade(SOFA, 0.72), 0.95 - Math.abs(dy) * 0.4); if (x % 8 < 4) { img.ellipse(x, y - 5, 0.9, 1.2, shade(SOFA, 0.6), 0.8); img.ellipse(x, y + 5, 0.9, 1.2, shade(SOFA, 0.6), 0.8); } } }
  return img.png();
}
const TEX = { herringbone: herringboneTexture(), wallpaper: wallpaperTexture(), velvet: velvetTexture(), quilt: quiltTexture(), sofaV: leatherTexture(7, 0, SOFA_BACK), sofaH: leatherTexture(0, 5, SOFA_BODY) };

// ======================================================== models
const MODELS = {};
const model = (name, parts) => (MODELS[name] = parts);
const part = (name, m, geo, x = 0, y = 0, z = 0) => ({ name, mat: m, geo: move(geo, x, y, z) });
function uvScale(g, su, sv) { for (let k = 0; k < g.uv.length; k += 2) { g.uv[k] *= su; g.uv[k + 1] *= sv; } return g; }
const flat = (g) => g; // placeholder to keep calls readable

// ---- floor: 20 x 18 m, world coordinates (x -10..10, z -12..6), mesh named 'floor' so tap-to-walk still works
{
  const g = rotX(plane(20, 18), -PI / 2); move(g, 0, 0.001, -3);
  for (let k = 0; k < g.uv.length / 2; k++) { g.uv[k * 2] = g.p[k * 3] / PARQUET_TILE; g.uv[k * 2 + 1] = g.p[k * 3 + 2] / PARQUET_TILE; }
  model('floor_herringbone', [{ name: 'floor', mat: 'floor', geo: g }]);
}
// ---- ceiling: cream slab and recessed downlights (world coordinates); the AC cassettes are separate (ac_cassette)
{
  const H = 4.6, parts = [part('slab', 'ceiling', box(20.6, 0.2, 18.6), 0, H + 0.1, -3)];
  for (const x of [-8, -4, 0, 4, 8]) for (const z of [-10, -6.5, -3, 0.5, 4]) parts.push(part('downlight', 'glow', cyl(0.075, 0.075, 0.012, 20), x, H - 0.004, z));
  model('ceiling', parts);
}
// ---- wallpaper wall: the right wall (x = 10 inner face), 18 m long, floor to ceiling, with a skirting board
{
  const g = rotY(plane(18, 4.6), -PI / 2); move(g, 9.99, 2.3, -3); // faces -x
  for (let k = 0; k < g.uv.length / 2; k++) { g.uv[k * 2] = -g.p[k * 3 + 2] / WALLPAPER_TILE; g.uv[k * 2 + 1] = g.p[k * 3 + 1] / WALLPAPER_TILE; }
  model('wallpaper_wall', [{ name: 'wallpaper', mat: 'wallpaper', geo: g }, part('skirting', 'white', box(0.03, 0.12, 18), 9.97, 0.06, -3), part('rail', 'white', box(0.02, 0.05, 18), 9.98, 4.55, -3)]);
}
// ---- window: black frame with a 2 x 3 grid and bright daylight, facing +z, bottom centre at the origin
{
  const W = 2.2, Hh = 2.5, y0 = 0.85, parts = [];
  parts.push(part('daylight', 'daylight', box(W, Hh, 0.01), 0, y0 + Hh / 2, 0.005));
  parts.push(part('glass', 'glass', box(W, Hh, 0.012), 0, y0 + Hh / 2, 0.03, 'glass'));
  parts[1].name = 'glass';
  for (const y of [y0 - 0.03, y0 + Hh + 0.03]) parts.push(part('frame', 'black', box(W + 0.12, 0.06, 0.08), 0, y, 0.04));
  for (const x of [-W / 2 - 0.03, W / 2 + 0.03]) parts.push(part('frame', 'black', box(0.06, Hh + 0.12, 0.08), x, y0 + Hh / 2, 0.04));
  parts.push(part('mullion', 'black', box(0.04, Hh, 0.06), 0, y0 + Hh / 2, 0.04));
  for (const f of [1 / 3, 2 / 3]) parts.push(part('mullion', 'black', box(W, 0.04, 0.06), 0, y0 + Hh * f, 0.04));
  parts.push(part('sill', 'white', box(W + 0.3, 0.05, 0.2), 0, y0 - 0.075, 0.1));
  model('window', parts);
}
// ---- curtain: sheer pleated panel 1.5 m wide, 4.3 m tall on a black rod, facing +z, bottom centre at the origin
{
  const W = 1.5, Hc = 4.3, folds = 8, grid = (flip) => {
    const g = new Geo(), nu = 48, nv = 20;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; g.p.push((u - 0.5) * W, v * Hc, 0.05 * Math.sin(u * folds * PI * 2) * (0.5 + 0.5 * (1 - v)) + 0.03); g.uv.push(u, v); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) g.i.push(a, b, c, b, d, c); else g.i.push(a, c, b, b, c, d); }
    return g;
  };
  model('curtain', [{ name: 'curtain', mat: 'curtain', geo: grid(false) }, { name: 'curtain', mat: 'curtain', geo: grid(true) }, part('rod', 'black', rotZ(cyl(0.012, 0.012, W + 0.2, 8), PI / 2), 0, Hc + 0.02, 0.04)]);
}
// ---- sofa (reference photo): a boxy armless two-seater in #FFEFA2 leather, 1.5 m long, facing +z.
// Vertical channels on the slightly reclined back, horizontal channels on the seat, a plain front panel with a
// stitched seam along its top edge, and four short steel feet.
{
  const L = 1.5, D = 0.62, parts = [];
  const surf = (nu, nv, fn) => { const g = new Geo(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = fn(i / nu, j / nv); g.p.push(r[0], r[1], r[2]); g.uv.push(r[3], r[4]); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; g.i.push(a, c, b, b, c, d); } return g; };
  const faceAway = (g, cx, cy, cz) => { for (let t = 0; t < g.i.length; t += 3) { const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3]; const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * ((g.p[a] + g.p[b] + g.p[c]) / 3 - cx) + ny * ((g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3 - cy) + nz * ((g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3 - cz) < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; } } return g; };
  const warp = (t) => Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 2)); // bunches the grid towards the edges so they can be rounded
  const roundBox = (w, h, d, r, n) => { // rounded box: grid points bunched near the edges, analytic normals
    const g = box(w, h, d, n, n, n), hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, nr = [];
    for (let k = 0; k < g.p.length; k += 3) {
      const x = warp(g.p[k] / (w / 2)) * (w / 2), y = warp(g.p[k + 1] / (h / 2)) * (h / 2), z = warp(g.p[k + 2] / (d / 2)) * (d / 2);
      const qx = Math.max(-hx, Math.min(hx, x)), qy = Math.max(-hy, Math.min(hy, y)), qz = Math.max(-hz, Math.min(hz, z));
      let dx = x - qx, dy = y - qy, dz = z - qz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      g.p[k] = qx + dx * r; g.p[k + 1] = qy + dy * r; g.p[k + 2] = qz + dz * r; nr.push(dx, dy, dz);
    }
    g.nrm = nr; return g;
  };
  const seamTube = (pts, r, seg) => { // a thin cord along a straight polyline
    const g = new Geo(), n = pts.length;
    for (let i = 0; i < n; i++) { const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map((x) => x / tl); let sd = [-t[2], 0, t[0]]; const sl = Math.hypot(...sd) || 1; sd = sd.map((x) => x / sl); const nm = [sd[1] * t[2] - sd[2] * t[1], sd[2] * t[0] - sd[0] * t[2], sd[0] * t[1] - sd[1] * t[0]]; for (let j = 0; j <= seg; j++) { const th = (j / seg) * PI * 2; g.p.push(p[0] + (Math.cos(th) * nm[0] + Math.sin(th) * sd[0]) * r, p[1] + (Math.cos(th) * nm[1] + Math.sin(th) * sd[1]) * r, p[2] + (Math.cos(th) * nm[2] + Math.sin(th) * sd[2]) * r); g.uv.push(i / n, j / seg); } }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; g.i.push(a, c, b, b, c, d); }
    return faceAway(g, (pts[0][0] + pts[n - 1][0]) / 2, pts[0][1] - 1, (pts[0][2] + pts[n - 1][2]) / 2);
  };
  // four short brushed-steel feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push({ name: 'foot', mat: 'footSteel', geo: move(box(0.1, 0.05, 0.075), sx * (L / 2 - 0.12), 0.025, sz * (D / 2 - 0.1)) });
  // body: base, front panel and the two end panels in one rounded block
  parts.push({ name: 'body', mat: 'sofaPlain', geo: move(roundBox(L, 0.42, D, 0.05, 14), 0, 0.26, 0) });
  // seat top: five horizontal channels (ridges across the depth), valleys at the painted seams
  const sx0 = -L / 2 + 0.045, sx1 = L / 2 - 0.045, sz0 = -D / 2 + 0.11, sz1 = D / 2 - 0.045; // the back stands at the rear
  const seat = surf(60, 100, (u, v) => { const x = sx0 + u * (sx1 - sx0), z = sz0 + v * (sz1 - sz0), ridge = 0.5 - 0.5 * Math.cos(2 * PI * 5 * v); return [x, 0.4715 + 0.011 * ridge, z, u, v]; });
  parts.push({ name: 'seat', mat: 'sofaH', geo: faceAway(seat, 0, -5, 0) });
  // back: a slightly reclined slab with seven vertical channels on its front face
  const tilt = -0.1, backC = [0, 0.67, -0.25];
  const place = (g) => { rotX(g, tilt); return move(g, backC[0], backC[1], backC[2]); };
  parts.push({ name: 'back', mat: 'sofaPlain', geo: place(roundBox(L, 0.46, 0.12, 0.045, 14)) });
  const bx0 = -L / 2 + 0.045, bx1 = L / 2 - 0.045, by0 = -0.17, by1 = 0.17;
  const backFace = surf(110, 30, (u, v) => { const x = bx0 + u * (bx1 - bx0), y = by0 + v * (by1 - by0), ridge = 0.5 - 0.5 * Math.cos(2 * PI * 7 * u); return [x, y, 0.0605 + 0.011 * ridge, u, 1 - v]; });
  parts.push({ name: 'back_face', mat: 'sofaV', geo: place(faceAway(backFace, 0, 0, -5)) });
  // stitched seam along the top edge of the front panel
  const seamPts = []; for (let k = 0; k <= 24; k++) seamPts.push([-L / 2 + 0.05 + (k / 24) * (L - 0.1), 0.462, D / 2 - 0.016]);
  parts.push({ name: 'seam', mat: 'sofaSeam', geo: seamTube(seamPts, 0.0032, 6) });
  model('booth_sofa', parts);
}
// ---- round oak table: 0.9 m top, black pedestal
model('table_round', [part('top', 'oak', cyl(0.45, 0.45, 0.04, 44), 0, 0.73, 0), part('edge', 'black', cyl(0.455, 0.455, 0.012, 44), 0, 0.707, 0), part('stem', 'black', cyl(0.045, 0.045, 0.68, 18), 0, 0.36, 0), part('base', 'black', cyl(0.3, 0.3, 0.035, 28), 0, 0.0175, 0)]);
// ---- square table: 0.75 m laminate top, four black legs
{
  const parts = [part('top', 'laminate', box(0.75, 0.032, 0.75), 0, 0.734, 0), part('edge', 'black', box(0.756, 0.012, 0.756), 0, 0.716, 0)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part('leg', 'black', box(0.04, 0.7, 0.04), sx * 0.325, 0.35, sz * 0.325));
  model('table_square', parts);
}
// ---- green chair, facing +z, seat centre at the origin (see the tub chair notes above)
{
  const parts = [];
  const surf = (nu, nv, fn) => { // parametric surface; fn(u, v) -> [x, y, z, uu, vv]
    const g = new Geo();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = fn(i / nu, j / nv); g.p.push(r[0], r[1], r[2]); g.uv.push(r[3], r[4]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; g.i.push(a, c, b, b, c, d); }
    return g;
  };
  const faceAway = (g, cx, cy, cz, flip) => { // make every triangle face away from (cx,cy,cz), or towards it when flip
    for (let t = 0; t < g.i.length; t += 3) {
      const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
      const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const dot = nx * ((g.p[a] + g.p[b] + g.p[c]) / 3 - cx) + ny * ((g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3 - cy) + nz * ((g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3 - cz);
      if (flip ? dot > 0 : dot < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; }
    }
    return g;
  };
  const roundBox = (w, h, d, r, sw, sh, sd) => { // box with rounded edges and corners, analytic normals
    const g = box(w, h, d, sw, sh, sd), hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, nr = [];
    for (let k = 0; k < g.p.length; k += 3) {
      const x = g.p[k], y = g.p[k + 1], z = g.p[k + 2], qx = Math.max(-hx, Math.min(hx, x)), qy = Math.max(-hy, Math.min(hy, y)), qz = Math.max(-hz, Math.min(hz, z));
      let dx = x - qx, dy = y - qy, dz = z - qz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      g.p[k] = qx + dx * r; g.p[k + 1] = qy + dy * r; g.p[k + 2] = qz + dz * r; nr.push(dx, dy, dz);
    }
    g.nrm = nr; return g;
  };
  const tube = (path, r, seg, closed) => { // a thin round cord along a 3D path (the piping)
    const pts = closed ? [...path, path[0]] : path, n = pts.length, g = new Geo();
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map((x) => x / tl);
      let sd = [-t[2], 0, t[0]]; const sl = Math.hypot(...sd) || 1; sd = sd.map((x) => x / sl);
      const nm = [sd[1] * t[2] - sd[2] * t[1], sd[2] * t[0] - sd[0] * t[2], sd[0] * t[1] - sd[1] * t[0]];
      for (let j = 0; j <= seg; j++) { const th = (j / seg) * PI * 2; g.p.push(p[0] + (Math.cos(th) * nm[0] + Math.sin(th) * sd[0]) * r, p[1] + (Math.cos(th) * nm[1] + Math.sin(th) * sd[1]) * r, p[2] + (Math.cos(th) * nm[2] + Math.sin(th) * sd[2]) * r); g.uv.push(i / n, j / seg); }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; g.i.push(a, c, b, b, c, d); }
    // faces outwards from the cord's axis
    const axis = (i) => pts[Math.min(n - 1, Math.floor(i / (seg + 1)))];
    for (let t = 0; t < g.i.length; t += 3) { const a = g.i[t], ax = axis(a), v = [g.p[a * 3] - ax[0], g.p[a * 3 + 1] - ax[1], g.p[a * 3 + 2] - ax[2]]; const [p0, p1, p2] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3]; const ux = g.p[p1] - g.p[p0], uy = g.p[p1 + 1] - g.p[p0 + 1], uz = g.p[p1 + 2] - g.p[p0 + 2], vx = g.p[p2] - g.p[p0], vy = g.p[p2 + 1] - g.p[p0 + 1], vz = g.p[p2 + 2] - g.p[p0 + 2]; if ((uy * vz - uz * vy) * v[0] + (uz * vx - ux * vz) * v[1] + (ux * vy - uy * vx) * v[2] < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; } }
    return g;
  };
  const { A, B, T, PHI, Y0 } = CH, NU = 110, NV = 18, IN = [0, 0.6, -0.05]; // IN: a point inside the shell
  const phiOf = (u) => -PHI + 2 * PHI * u;
  // shell: outer wall, grooved inner wall (the quilting), rim, and the two cut ends of the arms
  parts.push({ name: 'shell_outer', mat: 'velvet', geo: faceAway(surf(NU, NV, (u, v) => { const p = phiOf(u), [x, z] = chPath(p, A, B); return [x, Y0 + v * (chShellH(p) - Y0), z, u * 3, v]; }), ...IN, false) });
  parts.push({ name: 'shell_inner', mat: 'velvetQuilt', geo: faceAway(surf(NU, NV, (u, v) => { const p = phiOf(u), gv = chGroove(p, v), [x, z] = chPath(p, A - T - 0.007 * gv, B - T - 0.007 * gv); return [x, Y0 + v * (chShellH(p) - Y0), z, u, 1 - v]; }), ...IN, true) });
  parts.push({ name: 'shell_rim', mat: 'velvet', geo: (() => { const g = surf(NU, 6, (u, v) => { const p = phiOf(u), [xo, zo] = chPath(p, A, B), [xi, zi] = chPath(p, A - T, B - T), h = chShellH(p); return [xo + (xi - xo) * v, h + 0.006 * Math.sin(PI * v), zo + (zi - zo) * v, u * 3, v]; }); for (let t = 0; t < g.i.length; t += 3) { const a = g.i[t] * 3, b = g.i[t + 1] * 3, c = g.i[t + 2] * 3; const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2]; if (uz * vx - ux * vz < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; } } return g; })() });
  for (const end of [0, 1]) { // each cut end faces away from a point on the wall body next to it
    const pb = chPath(phiOf(end) + (end ? -0.35 : 0.35), (A + A - T) / 2, (B + B - T) / 2);
    parts.push({ name: 'shell_end', mat: 'velvet', geo: faceAway(surf(6, NV, (u, v) => { const p = phiOf(end), [xo, zo] = chPath(p, A, B), [xi, zi] = chPath(p, A - T, B - T), h = chShellH(p) + 0.006 * Math.sin(PI * u); return [xo + (xi - xo) * u, Y0 + v * (h - Y0), zo + (zi - zo) * u, u, v]; }), pb[0], 0.5, pb[1], false) });
  }
  // seat: a thick rounded cushion that runs out past the arms, with piping round its top edge
  parts.push({ name: 'seat', mat: 'velvet', geo: move(roundBox(0.53, 0.17, 0.5, 0.055, 26, 10, 26), 0, 0.385, 0.02) });
  const seatPath = []; for (let k = 0; k < 72; k++) { const t = (k / 72) * PI * 2, c = Math.cos(t), sn = Math.sin(t), q = 6; seatPath.push([0.252 * Math.sign(c) * Math.pow(Math.abs(c), 2 / q), 0.473, 0.02 + 0.238 * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / q)]); }
  parts.push({ name: 'piping', mat: 'piping', geo: tube(seatPath, 0.0065, 8, true) });
  const rimPath = []; for (let k = 0; k <= 120; k++) { const p = phiOf(k / 120), [x, z] = chPath(p, A - 0.004, B - 0.004); rimPath.push([x, chShellH(p) + 0.004, z]); }
  parts.push({ name: 'piping', mat: 'piping', geo: tube(rimPath, 0.0065, 8, false) });
  // tapered black legs splayed outwards, a brass cap near the foot and a rubber tip
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lean = 0.1, L = 0.34, leg = [
      { name: 'leg', mat: 'legBlack', geo: cyl(0.03, 0.0155, L, 14) },
      { name: 'cap', mat: 'brassCap', geo: move(cyl(0.0198, 0.0188, 0.055, 18), 0, -L / 2 + 0.07, 0) },
      { name: 'foot', mat: 'legBlack', geo: move(cyl(0.0135, 0.0125, 0.022, 14), 0, -L / 2 + 0.011, 0) },
    ];
    for (const p of leg) { rotZ(p.geo, lean * sx); rotX(p.geo, -lean * sz); move(p.geo, sx * 0.205, 0.335 - L / 2 + 0.005, sz * 0.19); parts.push(p); }
  }
  model('chair_green', parts);
}
// ---- ceiling cassette air conditioner (reference photo of a 4-way Daikin-style unit seen from below).
// The origin is the ceiling plane at the unit's centre; the unit hangs down (-y). 0.95 m square panel.
{
  const parts = [];
  // convex / star-shaped polygon [x,z] extruded between y0 (top) and y1 (bottom, y1 < y0), every face turned away from the centre
  const poly = (pts, y0, y1) => {
    const g = new Geo(), n = pts.length;
    const cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n;
    for (const [y, up] of [[y0, true], [y1, false]]) {
      const base = g.n; g.p.push(cx, y, cz); g.uv.push(0.5, 0.5);
      for (const p of pts) { g.p.push(p[0], y, p[1]); g.uv.push(p[0], p[1]); }
      for (let i = 0; i < n; i++) { const a = base + 1 + i, b = base + 1 + ((i + 1) % n); if (up) g.i.push(base, b, a); else g.i.push(base, a, b); }
    }
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n], base = g.n; g.p.push(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1], p[0], y1, p[1]); g.uv.push(0, 0, 1, 0, 1, 1, 0, 1); g.i.push(base, base + 1, base + 2, base, base + 2, base + 3); }
    const my = (y0 + y1) / 2;
    for (let t = 0; t < g.i.length; t += 3) { // face away from the centre
      const [a, b, c] = [g.i[t] * 3, g.i[t + 1] * 3, g.i[t + 2] * 3];
      const ux = g.p[b] - g.p[a], uy = g.p[b + 1] - g.p[a + 1], uz = g.p[b + 2] - g.p[a + 2], vx = g.p[c] - g.p[a], vy = g.p[c + 1] - g.p[a + 1], vz = g.p[c + 2] - g.p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * ((g.p[a] + g.p[b] + g.p[c]) / 3 - cx) + ny * ((g.p[a + 1] + g.p[b + 1] + g.p[c + 1]) / 3 - my) + nz * ((g.p[a + 2] + g.p[b + 2] + g.p[c + 2]) / 3 - cz) < 0) { const k = g.i[t + 1]; g.i[t + 1] = g.i[t + 2]; g.i[t + 2] = k; }
    }
    return g;
  };
  // a squircle with concave sides and bulging corners (the bezel outline in the photo)
  const bezel = (half, n, wave, count = 96) => { const pts = []; for (let k = 0; k < count; k++) { const t = (k / count) * PI * 2, c = Math.cos(t), sn = Math.sin(t), f = 1 - wave * Math.cos(4 * t); pts.push([half * f * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), half * f * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n)]); } return pts; };
  // outer decorative panel, flush with the ceiling
  parts.push({ name: 'panel', mat: 'acCream', geo: poly(bezel(0.475, 14, 0, 120), 0, -0.035) });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push({ name: 'corner', mat: 'acCreamLight', geo: poly([[0.34, 0.34], [0.46, 0.34], [0.46, 0.46], [0.34, 0.46]].map(([x, z]) => [x * sx, z * sz]), -0.035, -0.04) });
  // dark air outlets and the four curved louvre flaps, one on each side
  for (let side = 0; side < 4; side++) {
    const ang = side * PI / 2, ca = Math.cos(ang), sa = Math.sin(ang);
    const to = (s, w) => [s * ca - w * sa, s * sa + w * ca]; // s along the side, w away from the centre
    const slot = [[-0.29, 0.37], [0.29, 0.37], [0.29, 0.46], [-0.29, 0.46]].map(([s, w]) => to(s, w));
    parts.push({ name: 'outlet', mat: 'acDark', geo: poly(slot, -0.034, -0.038) });
    const flap = []; const N = 24;
    for (let k = 0; k <= N; k++) { const s = -0.27 + (0.54 * k) / N, e = Math.max(0, 1 - Math.pow(s / 0.27, 2)); flap.push(to(s, 0.405 - 0.012 * e - 0.045 * Math.pow(e, 0.7))); }
    for (let k = N; k >= 0; k--) { const s = -0.27 + (0.54 * k) / N, e = Math.max(0, 1 - Math.pow(s / 0.27, 2)); flap.push(to(s, 0.405 - 0.012 * e + 0.045 * Math.pow(e, 0.7))); }
    parts.push({ name: 'flap', mat: 'acCream', geo: poly(flap, -0.04, -0.056) });
  }
  // raised bezel with concave sides, a stepped inner border, then the grille
  parts.push({ name: 'bezel', mat: 'acCream', geo: poly(bezel(0.385, 4, 0.045), -0.035, -0.062) });
  parts.push({ name: 'border', mat: 'acCreamLight', geo: poly(bezel(0.335, 6, 0.02), -0.062, -0.07) });
  // suction grille: dark back, fine slats, three dividers and a thin frame, a tiny logo above it
  const G = 0.5;
  parts.push({ name: 'grille_back', mat: 'acDark', geo: move(box(G, 0.004, G), 0, -0.0715, 0) });
  const slats = 40;
  for (let k = 0; k < slats; k++) parts.push({ name: 'slat', mat: 'acCreamLight', geo: move(box(G - 0.01, 0.014, 0.0048), 0, -0.0775, -G / 2 + 0.012 + k * (G - 0.024) / (slats - 1)) });
  for (const x of [-G / 4, 0, G / 4]) parts.push({ name: 'divider', mat: 'acCream', geo: move(box(0.012, 0.018, G), x, -0.079, 0) });
  for (const z of [-G / 2, G / 2]) parts.push({ name: 'frame', mat: 'acCream', geo: move(box(G + 0.02, 0.018, 0.014), 0, -0.079, z) });
  for (const x of [-G / 2, G / 2]) parts.push({ name: 'frame', mat: 'acCream', geo: move(box(0.014, 0.018, G), x, -0.079, 0) });
  parts.push({ name: 'logo', mat: 'acDark', geo: move(box(0.05, 0.002, 0.007), 0, -0.0725, -G / 2 - 0.035) });
  model('ac_cassette', parts);
}
// ---- pendants: attach point at the origin, hanging down. The mesh named 'bulb' is what switches on and off.
{
  const globe = [part('cord', 'brass', cyl(0.004, 0.004, 0.86, 6), 0, -0.43, 0), part('canopy', 'brass', cyl(0.04, 0.05, 0.03, 14), 0, -0.015, 0), part('collar', 'brass', cyl(0.035, 0.05, 0.1, 14), 0, -0.93, 0), part('bulb', 'glow', sphere(0.18, 40), 0, -1.12, 0), part('ring', 'brass', cyl(0.06, 0.06, 0.012, 20), 0, -0.96, 0)];
  globe[3].name = 'bulb';
  model('pendant_globe', globe);
  const cone = [part('cord', 'brass', cyl(0.004, 0.004, 0.8, 6), 0, -0.4, 0), part('canopy', 'brass', cyl(0.04, 0.05, 0.03, 14), 0, -0.015, 0), part('shade', 'brass', cyl(0.045, 0.17, 0.3, 28), 0, -0.95, 0), part('bulb', 'glow', cyl(0.155, 0.155, 0.006, 24), 0, -1.1, 0)];
  cone[3].name = 'bulb';
  model('pendant_cone', cone);
}
// ---- linear LED bar: 2.4 m along x, suspended on two cables, attach point at the origin
model('linear_light', [part('housing', 'black', box(2.4, 0.07, 0.1), 0, -0.6, 0), { name: 'bulb', mat: 'glow', geo: move(box(2.32, 0.01, 0.06), 0, -0.639, 0) }, part('cable', 'black', cyl(0.003, 0.003, 0.6, 5), -0.9, -0.3, 0), part('cable', 'black', cyl(0.003, 0.003, 0.6, 5), 0.9, -0.3, 0)]);
// ---- water dispenser: white cabinet with a blue 19 L bottle on top
model('water_dispenser', [part('cabinet', 'white', box(0.34, 0.9, 0.34), 0, 0.45, 0), part('tap', 'blue', box(0.08, 0.05, 0.05), 0, 0.78, 0.18), part('tray', 'iron', box(0.2, 0.02, 0.1), 0, 0.7, 0.2), part('bottle', 'blue', cyl(0.125, 0.125, 0.42, 28), 0, 1.11, 0), part('shoulder', 'blue', cyl(0.05, 0.125, 0.07, 28), 0, 1.355, 0), part('neck', 'blue', cyl(0.05, 0.05, 0.06, 20), 0, 1.42, 0), part('cap', 'white', cyl(0.052, 0.052, 0.02, 20), 0, 1.46, 0)]);

// ======================================================== glTF writer
function writeGlb(name, parts) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [], images = [], textures = [];
  let offset = 0;
  const push = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; const v = { buffer: 0, byteOffset: offset, byteLength: buf.length }; if (target) v.target = target; bufferViews.push(v); chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad; return bufferViews.length - 1; };
  const texIndex = {}, matIndex = {};
  const useMat = (mn) => {
    if (matIndex[mn] !== undefined) return matIndex[mn];
    const m = MATS[mn]; if (!m) throw new Error('no material ' + mn);
    const pbr = { baseColorFactor: [...m.color, m.alpha], metallicFactor: m.metal, roughnessFactor: m.rough };
    if (m.tex) { if (texIndex[m.tex] === undefined) { images.push({ bufferView: push(TEX[m.tex]), mimeType: 'image/png' }); textures.push({ sampler: 0, source: images.length - 1 }); texIndex[m.tex] = textures.length - 1; } pbr.baseColorTexture = { index: texIndex[m.tex] }; }
    const def = { name: mn, pbrMetallicRoughness: pbr };
    if (m.alpha < 1) def.alphaMode = 'BLEND';
    if (m.emissive) def.emissiveFactor = m.emissive;
    if (m.double) def.doubleSided = true;
    materials.push(def); return (matIndex[mn] = materials.length - 1);
  };
  // merge parts that share a material and a mesh name into one mesh
  const groups = {};
  for (const p of parts) (groups[p.mat + '|' + p.name] ||= { mat: p.mat, name: p.name, geos: [] }).geos.push(p.geo);
  const kids = [];
  for (const gr of Object.values(groups)) {
    const g = new Geo(), nrm = [];
    for (const x of gr.geos) { const base = g.n; g.p.push(...x.p); g.uv.push(...x.uv); for (const v of (x.nrm || normals(x))) nrm.push(v); for (const k of x.i) g.i.push(k + base); }
    const pos = Float32Array.from(g.p), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let k = 0; k < pos.length; k += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], pos[k + c]); max[c] = Math.max(max[c], pos[k + c]); }
    const big = g.n > 65535;
    const vp = push(Buffer.from(pos.buffer), 34962), vn = push(Buffer.from(Float32Array.from(nrm).buffer), 34962), vt = push(Buffer.from(Float32Array.from(g.uv).buffer), 34962), vi = push(Buffer.from((big ? Uint32Array : Uint16Array).from(g.i).buffer), 34963);
    const a = accessors.length;
    accessors.push({ bufferView: vp, componentType: 5126, count: g.n, type: 'VEC3', min, max }, { bufferView: vn, componentType: 5126, count: g.n, type: 'VEC3' }, { bufferView: vt, componentType: 5126, count: g.n, type: 'VEC2' }, { bufferView: vi, componentType: big ? 5125 : 5123, count: g.i.length, type: 'SCALAR' });
    meshes.push({ name: gr.name, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: useMat(gr.mat) }] });
    nodes.push({ name: gr.name, mesh: meshes.length - 1 }); kids.push(nodes.length);
  }
  const json = { asset: { version: '2.0', generator: 'tool/gen_environment_glb.js' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, children: kids }, ...nodes], meshes, materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews, buffers: [{ byteLength: offset }] };
  let jb = Buffer.from(JSON.stringify(json)); jb = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), total = 12 + 8 + jb.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.write('glTF', 0, 'ascii'); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4, 'ascii');
  const FOLDER = {'floor_herringbone':'environment','ceiling':'environment','wallpaper_wall':'environment','window':'environment','curtain':'environment','outside_ground':'environment','booth_sofa':'furniture','table_round':'furniture','table_square':'furniture','chair_green':'furniture','bench':'furniture','shelf_half':'fixtures','service_counter':'fixtures','checkout_counter':'fixtures','counter_wing':'fixtures','wall_display':'fixtures','fridge_bay_36':'fixtures','fridge_bay_29':'fixtures','water_dispenser':'fixtures','gate':'fixtures','ac_cassette':'fixtures','lamp':'lighting','counter_lamp':'lighting','pendant_globe':'lighting','pendant_cone':'lighting','linear_light':'lighting','plant':'decor','planter':'decor','tree':'decor','chef':'characters','cake_slices':'showcase','fruit_muffin':'showcase','oatmeal_cookies':'showcase'};
  const file = path.join(OUT, FOLDER[name], name + '.glb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([h, jh, jb, bh, bin]));
  console.log('wrote', path.relative(process.cwd(), file), total, 'bytes,', Object.keys(groups).length, 'meshes');
}
for (const [name, parts] of Object.entries(MODELS)) writeGlb(name, parts);
const dbg = path.join(__dirname, '..', 'build', 'env_textures');
try { fs.mkdirSync(dbg, { recursive: true }); for (const [n, b] of Object.entries(TEX)) fs.writeFileSync(path.join(dbg, n + '.png'), b); } catch (e) { /* optional */ }
