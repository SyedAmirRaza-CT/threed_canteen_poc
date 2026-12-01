// Builds the plated counter displays (assets/models/showcase/*.glb) from the
// loose parts in assets/models/parts/: the shared plate.glb plus the item models.
//
// Every buyable unit is its own set of meshes named  unit<N>_*  (N = 1..stock),
// and the plate is named  plate.  At runtime the store hides the highest units
// first as stock is bought (see StoreBuilder / StoreScene.syncShelf), so the
// number of units on a plate IS the stock of the product.
//
// Run order:  node tool/gen_bakery_units_glb.js   (plate + single items)
//             node tool/gen_cookies_glb.js, gen_muffin_glb.js, gen_bakery_glb.js
//             node tool/gen_plated_glb.js          (this file)
const K = require('./glb_kit.js');
const { path, readGlbParts, writeParts, cloneGeo, pose } = K;

const PARTS = path.join(__dirname, '..', 'assets', 'models', 'parts');
const OUT = path.join(__dirname, '..', 'assets', 'models', 'showcase');
const PLATE_TOP = 0.0125; // plate surface height at scale 1
const SMOOTH = new Set(['plate', 'dough', 'glaze', 'pastry', 'cookie']);

const part = (file) => readGlbParts(path.join(PARTS, file + '.glb'));
function plateParts(scale) {
  return part('plate').map((p) => {
    for (let k = 0; k < p.geo.p.length; k++) p.geo.p[k] *= scale;
    return { ...p, name: 'plate', smooth: true };
  });
}

// one item model repeated once per slot; slot = {x, y, z, yaw, rx, rz}
function repeatOnPlate(src, plateScale, slots) {
  const top = PLATE_TOP * plateScale, out = plateParts(plateScale), base = part(src);
  slots.forEach((s, k) => {
    for (const p of base) {
      const geo = pose(cloneGeo(p.geo), { tx: s.x, ty: top + (s.y || 0), tz: s.z, yaw: s.yaw ?? (k * 2.4), rx: s.rx || 0, rz: s.rz || 0 });
      out.push({ name: `unit${k + 1}_${p.name}`, mat: p.mat, geo, smooth: SMOOTH.has(p.name) });
    }
  });
  return out;
}

// tiny deterministic jitter
const jr = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const ring = (n, r, a0 = 0, y = 0) => Array.from({ length: n }, (_, k) => ({ x: Math.sin(a0 + (k / n) * Math.PI * 2) * r, z: Math.cos(a0 + (k / n) * Math.PI * 2) * r, y, yaw: k * 2.1 + a0 }));
// a pile of n flat units
const pile = (cx, cz, n, step, jit = 0.004) => Array.from({ length: n }, (_, i) => ({ x: cx + (jr(i, 1) - 0.5) * jit * 2, z: cz + (jr(i, 2) - 0.5) * jit * 2, y: i * step, yaw: i * 2.4 + cx * 40, rz: (jr(i, 3) - 0.5) * 0.05 }));
// a unit standing on its edge against a pile (side = +1 right of it, -1 left)
const lean = (cx, cz, rad, side, k) => ({ x: cx + side * (rad + 0.013), z: cz + 0.012, y: rad * 0.96, rz: -side * 1.26, yaw: -side * 0.9 + k * 0.1 });
const grid3 = [];
for (const z of [-0.07, 0, 0.07]) for (const x of [-0.07, 0, 0.07]) grid3.push({ x, z });

// Every plate is filled; the number of units is the stock of the product
// (shown twice on the counter, see showcase_pieces.dart).
const MODELS = {
  // 5 round + 1 in the middle
  fruit_muffin: () => repeatOnPlate('fruit_muffin', 1.6, [...ring(5, 0.108, 0.3), { x: 0, z: 0, yaw: 1.1 }]), // 6
  // 3x3 plus 4 bridging on top
  walnut_brownie: () => repeatOnPlate('walnut_brownie', 1.45, [
    ...grid3.map((p, k) => ({ ...p, yaw: (k % 2 ? 0.05 : -0.04) * (k + 1) })),
    ...[[-0.035, -0.035], [0.035, -0.035], [-0.035, 0.035], [0.035, 0.035]].map(([x, z], k) => ({ x, z, y: 0.0265, yaw: (k - 1.5) * 0.08 })),
  ]), // 13
  // ring of 5, 3 above, 1 on top
  choc_donut: () => repeatOnPlate('choc_donut', 1.5, [...ring(5, 0.095, 0.2), ...ring(3, 0.045, 0.6, 0.027), { x: 0, z: 0, y: 0.054, yaw: 0.9, rx: 0.04 }]), // 9
  puff_pastry: () => repeatOnPlate('puff_pastry', 1.5, [...ring(5, 0.095, 0.2), ...ring(3, 0.05, 0.9, 0.03), { x: 0, z: 0, y: 0.058, yaw: 0.7, rz: 0.15 }]), // 9
  // ring of 9, ring of 5 on top, one in the middle on top
  nankhatai: () => repeatOnPlate('nankhatai', 1.25, [...ring(9, 0.09, 0.3), ...ring(5, 0.048, 0.5, 0.017), { x: 0, z: 0, y: 0.034, yaw: 2.2 }]), // 15
  // two piles with one leaning on each outer side
  oat_cookie: () => repeatOnPlate('oat_cookie', 1.35, [
    ...pile(-0.065, 0.03, 6, 0.0125), ...pile(0.065, 0.03, 5, 0.0125), ...pile(0, -0.065, 5, 0.0125), lean(0.065, 0.03, 0.045, 1, 0), lean(-0.065, 0.03, 0.045, -1, 1),
  ]), // 18
  digestive_biscuit: () => repeatOnPlate('digestive_biscuit', 1.5, [
    ...pile(-0.07, 0.03, 7, 0.0087, 0.003), ...pile(0.07, 0.03, 6, 0.0087, 0.003), ...pile(0, -0.07, 5, 0.0087, 0.003), lean(0.07, 0.03, 0.05, 1, 0), lean(-0.07, 0.03, 0.05, -1, 1),
  ]), // 20
  choc_chunk_cookie: () => repeatOnPlate('choc_chunk_cookie', 1.45, [...ring(6, 0.1, 0.2), ...ring(3, 0.047, 0.7, 0.016), { x: 0, z: 0, y: 0.032, yaw: 0.4 }]), // 10
  // six slices in a ring, tips together, rims out (apex 12 mm off the centre)
  chocolate_cake_slice: () => repeatOnPlate('chocolate_cake_slice', 1.15, Array.from({ length: 6 }, (_, k) => {
    const th = 0.3 + (k / 6) * Math.PI * 2;
    return { x: Math.sin(th) * 0.012, z: Math.cos(th) * 0.012, yaw: th };
  })), // 6
};
// show-case file name (assets/models/showcase) for each
const OUT_NAME = { fruit_muffin: 'fruit_muffin', walnut_brownie: 'walnut_brownie', choc_donut: 'choc_donut', puff_pastry: 'puff_pastry', nankhatai: 'nankhatai', oat_cookie: 'oat_cookie_stack', digestive_biscuit: 'digestive_biscuits', choc_chunk_cookie: 'oatmeal_cookies', chocolate_cake_slice: 'chocolate_cake_slices' };

function bounds(parts) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.geo.p[k + c]); mx[c] = Math.max(mx[c], p.geo.p[k + c]); }
  return { w: +(mx[0] - mn[0]).toFixed(3), h: +(mx[1] - mn[1]).toFixed(3), d: +(mx[2] - mn[2]).toFixed(3) };
}
for (const [name, make] of Object.entries(MODELS)) {
  const parts = make();
  const units = new Set(parts.map((p) => /^unit(\d+)/.exec(p.name)?.[1]).filter(Boolean)).size;
  const b = bounds(parts);
  console.log(OUT_NAME[name].padEnd(22), 'units', units, ' w x h x d =', b.w, b.h, b.d);
  writeParts(path.join(OUT, OUT_NAME[name] + '.glb'), OUT_NAME[name], parts);
}
