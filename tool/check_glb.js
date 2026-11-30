// Reports open edges (holes / gaps) in GLB meshes: after welding vertices that
// share a position, every edge of a closed surface is used by exactly two
// triangles. Edges used once are boundary edges (a gap you can see through).
// Run:  node tool/check_glb.js [file.glb ...]     (default: all models)
const fs = require('fs');
const path = require('path');

function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB: ' + file);
  const jl = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const bin = b.subarray(20 + jl + 8);
  return { json, bin };
}
function accessor(json, bin, idx) {
  const a = json.accessors[idx], v = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const Arr = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Arr(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + a.count * comps * Arr.BYTES_PER_ELEMENT));
  return { data: out, comps, count: a.count };
}

function check(file) {
  const { json, bin } = readGlb(file);
  const key = new Map(), edges = new Map(), rows = [];
  // weld across ALL meshes of the file, so edges where two parts meet count as closed
  for (const mesh of json.meshes || []) for (const prim of mesh.primitives) {
    const pos = accessor(json, bin, prim.attributes.POSITION), idx = accessor(json, bin, prim.indices);
    const weld = new Array(pos.count), ys = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = [0, 1, 2].map((c) => Math.round(pos.data[i * 3 + c] * 1e4)).join(',');
      if (!key.has(k)) key.set(k, key.size);
      weld[i] = key.get(k); ys[weld[i]] = pos.data[i * 3 + 1];
    }
    for (let t = 0; t < idx.count; t += 3) {
      const tri = [weld[idx.data[t]], weld[idx.data[t + 1]], weld[idx.data[t + 2]]];
      if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue;
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3], k = a < b ? a + ':' + b : b + ':' + a, o = edges.get(k);
        if (o) o.n++; else edges.set(k, { n: 1, mesh: mesh.name, y: (ys[a] + ys[b]) / 2 });
      }
    }
  }
  const byMesh = {}, byY = {};
  let open = 0;
  for (const e of edges.values()) if (e.n === 1) { open++; byMesh[e.mesh] = (byMesh[e.mesh] || 0) + 1; const yk = (Math.round(e.y * 1000) / 1000).toFixed(3); byY[yk] = (byY[yk] || 0) + 1; }
  for (const [m, n] of Object.entries(byMesh)) rows.push({ mesh: m, open: n });
  return { rows, open, byY };
}

const OUT = path.join(__dirname, '..', 'assets', 'models');
const files = process.argv.length > 2 ? process.argv.slice(2) : [
  ...fs.readdirSync(OUT).filter((f) => f.endsWith('.glb')).map((f) => path.join(OUT, f)),
  ...fs.readdirSync(path.join(OUT, 'products')).filter((f) => f.endsWith('.glb')).map((f) => path.join(OUT, 'products', f)),
];
let bad = 0;
for (const f of files) {
  const { rows, open, byY } = check(f);
  console.log(`${open ? 'GAPS ' : 'ok   '} ${path.relative(OUT, f).padEnd(28)} open edges: ${String(open).padStart(4)}`);
  if (open && process.argv.length > 2) {
    for (const r of rows) console.log(`       - ${r.mesh}: ${r.open}`);
    const top = Object.entries(byY).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([y, n]) => `y=${y}m:${n}`).join('  ');
    console.log('       open edges by height: ' + top);
  }
  if (open) bad++;
}
console.log(bad ? `\n${bad} file(s) have open edges` : '\nno open edges');
