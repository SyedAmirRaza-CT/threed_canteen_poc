// Builds one plated display per menu item (assets/models/showcase/<id>.glb) from the
// photos in D:\WORKSPACE\productImages\shorite images 7-8-2024, and writes the generated
// Dart tables (products + shelf pieces) the store reads.
//
// Each item is a plate with N identical units (meshes named unit1_*, unit2_* ...).
// N = the stock of the product; buying hides the highest units first.
// The shapes come from a few families (tool/menu_kit.js) tuned per item, not scans.
// Run:  node tool/gen_plated_glb.js is separate; this file only needs parts/plate.glb:
//       node tool/gen_bakery_units_glb.js && node tool/gen_menu_glb.js
const K = require('./glb_kit.js');
const { path, fs, PI, readGlbParts, writeParts, cloneGeo, pose } = K;
const { FAMILY: F, M, rn } = require('./menu_kit.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'models', 'showcase');
const PARTS = path.join(ROOT, 'assets', 'models', 'parts');
const PLATE_TOP = 0.0125, PLATE_FLAT = 0.105;

// ---------------------------------------------------------------- layouts: slot = {x, y, z, yaw, rx, rz}
const ring = (n, r, a0 = 0, y = 0) => Array.from({ length: n }, (_, k) => ({ x: Math.sin(a0 + (k / n) * PI * 2) * r, z: Math.cos(a0 + (k / n) * PI * 2) * r, y, yaw: k * 2.1 + a0 }));
const grid = (cols, rows, dx, dz, y = 0) => { const o = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) o.push({ x: (i - (cols - 1) / 2) * dx, z: (j - (rows - 1) / 2) * dz, y, yaw: (i + j * 3) * 0.37 - 0.3 }); return o; };
const pile = (n, step, jit = 0.004, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => ({ x: cx + (rn(i, 1) - 0.5) * jit * 2, z: cz + (rn(i, 2) - 0.5) * jit * 2, y: i * step, yaw: (rn(i, 3) - 0.5) * 0.5 }));
const pyramid = (rows, step, dz) => { const o = []; for (let j = 0; j < rows; j++) for (let i = 0; i < rows - j; i++) o.push({ x: 0, z: (i - (rows - j - 1) / 2) * dz, y: j * step, yaw: (rn(i + j * 5, 4) - 0.5) * 0.2 }); return o; };
const round3 = [...ring(5, 0.088, 0.2), ...ring(3, 0.042, 0.6, 0.03), { x: 0, z: 0, y: 0.058, yaw: 0.9 }]; // 9: ring, 3 above, 1 on top
const L = {
  ring6: (r = 0.075) => ring(6, r, 0.3), ring4: (r = 0.085) => ring(4, r, 0.4), ring3: (r = 0.075) => ring(3, r, 0.5), ring5c: (r = 0.1) => [...ring(5, r, 0.2), { x: 0, z: 0, yaw: 1 }],
  grid32: (dx, dz) => grid(3, 2, dx, dz), grid22: (dx, dz) => grid(2, 2, dx, dz), grid21: (dx) => grid(2, 1, dx, 0), grid12: (dz) => grid(1, 2, 0, dz), grid13: (dz) => grid(1, 3, 0, dz),
  pile8: (step) => pile(8, step), round9: () => round3,
  row8: (dz) => Array.from({ length: 8 }, (_, i) => ({ x: (i % 2 ? 0.006 : -0.006), z: (i - 3.5) * dz, y: 0, yaw: 0.04 * (i % 3 - 1), rx: -0.12 })),
};
const donutDough = (id, glaze) => () => {
  const base = readGlbParts(path.join(PARTS, 'choc_donut.glb')).filter((p) => !p.name.startsWith('sprinkle'));
  for (const p of base) if (p.name === 'glaze') p.mat = { ...p.mat, color: K.fs ? glaze : glaze, key: 'glaze_' + id };
  return base.map((p) => ({ ...p, smooth: true, mat: p.mat }));
};
const hx = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// ---------------------------------------------------------------- the menu
// cat: bakery | snacks | fast | meals | drinks | fruits | dairy      side: -1 left cabinet, 1 right
const cake = (bands, top, topping, extra = {}) => ({ fam: 'cakeSlice', p: { bands, top, topping, ...extra }, lay: L.ring6(0.068) });
const trufflePieces = (topping) => ({ fam: 'layeredBlock', p: { w: 0.07, d: 0.06, bands: [[0.012, 0x2a160c], [0.006, 0x8a5a34], [0.012, 0x2a160c], [0.006, 0x8a5a34], [0.012, 0x2a160c]], top: 0x1c0e08, topRough: 0.25, topping }, lay: L.grid32(0.09, 0.085) });
const pizza = (cheese, toppings) => ({ fam: 'pizzaSlice', p: { cheese, toppings }, lay: ring(6, 0.012, 0.3).map((s, i) => ({ ...s, x: Math.sin(0.3 + (i / 6) * PI * 2) * 0.012, z: Math.cos(0.3 + (i / 6) * PI * 2) * 0.012, yaw: 0.3 + (i / 6) * PI * 2 })) });
const curry = (sauce, chunk, extra = {}) => ({ fam: 'curry', p: { sauce, chunk, ...extra }, lay: L.ring3(0.07) });
const combo = (sauce, chunk) => ({ fam: 'comboPlate', p: { sauce, chunk }, lay: L.grid12(0.19) });
const pasta = (pasta_, fleck, chicken) => ({ fam: 'pastaPlate', p: { pasta: pasta_, fleck, chicken }, lay: L.grid21(0.2) });
const shake = (liquid, extra = {}) => ({ fam: 'tallGlass', p: { liquid, ...extra }, lay: L.ring6(0.066) });
const MENU = [
  // ---- cakes and pastries
  { id: 'butter_scotch_pastry', name: 'Butter Scotch Pastry', cat: 'bakery', price: 90, cal: 360, veg: 1, ...cake([[0.013, 0xd9a85c, 0xf7ecd0], [0.007, 0xf7e7c2], [0.013, 0xd9a85c, 0xf7ecd0], [0.007, 0xf7e7c2], [0.013, 0xd9a85c, 0xf7ecd0]], 0xc9791f, 'nuts') },
  { id: 'newyork_cheesecake', name: 'New York Cheesecake', cat: 'bakery', price: 140, cal: 420, veg: 1, ...cake([[0.012, 0x7a4a2a], [0.04, 0xf6edd2, 0xf8f1dc]], 0xb0182b, 'berries') },
  { id: 'red_velvet_pastry', name: 'Red Velvet Pastry', cat: 'bakery', price: 110, cal: 380, veg: 1, ...cake([[0.013, 0xa0151f, 0xc8333f], [0.007, 0xf8f2e8], [0.013, 0xa0151f, 0xc8333f], [0.007, 0xf8f2e8], [0.013, 0xa0151f, 0xc8333f]], 0xf8f2e8, 'swirl') },
  { id: 'pineapple_upside_down', name: 'Pineapple Upside Down Cake', cat: 'bakery', price: 100, cal: 340, veg: 1, ...cake([[0.05, 0xe9c05a]], 0x4a2208, 'cherries', { topRough: 0.3 }) },
  { id: 'black_forest_pastry', name: 'Black Forest Pastry', cat: 'bakery', price: 120, cal: 400, veg: 1, fam: 'cylCake', p: { side: 0x2a160c, top: 0xf6f0e4 }, lay: L.ring4(0.082) },
  { id: 'soft_truffle_mini', name: 'Soft Truffle Mini', cat: 'bakery', price: 70, cal: 280, veg: 1, ...trufflePieces('disc') },
  { id: 'truffle_pastry', name: 'Truffle Pastry', cat: 'bakery', price: 85, cal: 330, veg: 1, ...trufflePieces('stick') },
  { id: 'banana_cake_slice', name: 'Banana Cake Slice', cat: 'bakery', price: 55, cal: 230, veg: 1, fam: 'layeredBlock', p: { w: 0.09, d: 0.026, bands: [[0.05, 0xb98040]], top: 0x7b4a22, topH: 0.007, topping: 'nuts' }, lay: L.row8(0.032) },
  { id: 'butter_cake_slice', name: 'Butter Cake Slice', cat: 'bakery', price: 50, cal: 240, veg: 1, fam: 'layeredBlock', p: { w: 0.09, d: 0.026, bands: [[0.05, 0xe8c067]], top: 0xb97a2e, topH: 0.007 }, lay: L.row8(0.032) },
  { id: 'multiseed_cake_slice', name: 'Multiseed Cake Slice', cat: 'bakery', price: 60, cal: 250, veg: 1, fam: 'layeredBlock', p: { w: 0.09, d: 0.026, bands: [[0.05, 0x8a5a2e]], top: 0x5a3418, topH: 0.007, topping: 'seeds' }, lay: L.row8(0.032) },
  { id: 'multiseed_cake_brick', name: 'Multiseed Cake Brick', cat: 'bakery', price: 160, cal: 900, veg: 1, fam: 'layeredBlock', p: { w: 0.13, d: 0.06, bands: [[0.055, 0x8a5a2e]], top: 0x5a3418, topH: 0.01, topping: 'seeds' }, lay: L.grid22(0.15, 0.08) },
  // ---- breads, buns, cookies
  { id: 'bread', name: 'Bread Slices', cat: 'bakery', price: 35, cal: 180, veg: 1, fam: 'slices', p: { w: 0.09, h: 0.095, crust: 0xa9672a, crumb: 0xf1e5c8, t: 0.012 }, lay: L.pile8(0.0135) },
  { id: 'bun', name: 'Bun', cat: 'bakery', price: 20, cal: 150, veg: 1, fam: 'bun', p: { c: 0xd98c38 }, lay: L.round9() },
  { id: 'rusk', name: 'Rusk', cat: 'bakery', price: 40, cal: 190, veg: 1, fam: 'slices', p: { w: 0.05, h: 0.075, arch: true, crust: 0xb87333, crumb: 0xe2b36b, t: 0.02 }, lay: L.pile8(0.021) },
  { id: 'chocolate_croissant', name: 'Chocolate Croissant', cat: 'bakery', price: 80, cal: 320, veg: 1, fam: 'croissant', p: { glaze: 0x1d0f0a }, lay: [...ring(4, 0.085, 0.3), { x: 0, z: 0, y: 0.03, yaw: 0.2 }] },
  { id: 'chocolate_ball', name: 'Chocolate Ball', cat: 'bakery', price: 45, cal: 210, veg: 1, fam: 'chocBall', p: {}, lay: L.grid32(0.085, 0.085) },
  { id: 'chocolate_muffin', name: 'Chocolate Muffin', cat: 'bakery', price: 65, cal: 330, veg: 1, fam: 'muffinLike', p: { liner: 0xcf4b4b, top: 0x4a2813, chips: 0x24120a }, lay: L.ring5c(0.09) },
  { id: 'coconut_cookies', name: 'Coconut Cookies', cat: 'bakery', price: 45, cal: 150, veg: 1, fam: 'bun', p: { c: 0xe9cf9b, r: 0.044, h: 0.015 }, lay: [...ring(6, 0.092, 0.2), ...ring(3, 0.045, 0.6, 0.013), { x: 0, z: 0, y: 0.026, yaw: 0.4 }] },
  { id: 'milk_donut', name: 'Milk Chocolate Donut', cat: 'bakery', price: 60, cal: 270, veg: 1, fam: 'donut', glaze: 0x6a3f24, p: {}, lay: L.round9() },
  // ---- snacks
  { id: 'paneer_patties', name: 'Paneer Patties', cat: 'snacks', price: 45, cal: 260, veg: 1, fam: 'patty', p: { w: 0.075 }, lay: [...grid(3, 2, 0.085, 0.085), { x: -0.03, z: 0, y: 0.024, yaw: 0.2 }, { x: 0.03, z: 0, y: 0.024, yaw: -0.2 }] },
  { id: 'paneer_patties_mini', name: 'Paneer Patties Mini', cat: 'snacks', price: 25, cal: 130, veg: 1, fam: 'patty', p: { w: 0.055 }, lay: grid(3, 3, 0.065, 0.065) },
  { id: 'baked_samosa', name: 'Baked Samosa', cat: 'snacks', price: 30, cal: 180, veg: 1, fam: 'samosa', p: {}, lay: [...ring(6, 0.07, 0.2), { x: 0, z: 0, y: 0.028, yaw: 0.5 }] },
  { id: 'spring_roll', name: 'Spring Roll', cat: 'snacks', price: 60, cal: 200, veg: 1, fam: 'roll', p: {}, lay: pyramid(3, 0.026, 0.03) },
  { id: 'chicken_poppers', name: 'Chicken Poppers', cat: 'snacks', price: 110, cal: 330, veg: 0, fam: 'poppers', p: {}, lay: [...ring(3, 0.07, 0.1), { x: 0, z: 0, yaw: 0.3 }] },
  { id: 'croquets', name: 'Croquettes', cat: 'snacks', price: 70, cal: 240, veg: 1, fam: 'croquette', p: {}, lay: pyramid(3, 0.034, 0.04) },
  { id: 'dumplings', name: 'Dumplings', cat: 'snacks', price: 120, cal: 280, veg: 1, fam: 'dumplings', p: {}, lay: ring(3, 0.095, 0.4) },
  // ---- pizza, burgers, sandwiches
  { id: 'pizza_8inch', name: '8 Inch Pizza', cat: 'fast', price: 180, cal: 600, veg: 1, ...pizza(0xf2d27a, [{ n: 5, c: 0xc0392b, r: 0.009 }, { n: 4, c: 0x1f1a14, r: 0.007 }, { n: 3, c: 0x4a8a3a, r: 0.007 }]) },
  { id: 'chicken_pizza', name: 'Chicken Pizza', cat: 'fast', price: 240, cal: 680, veg: 0, ...pizza(0xefd58a, [{ n: 6, c: 0xe3c690, r: 0.008 }, { n: 4, c: 0xe8b923, r: 0.005 }]) },
  { id: 'loaded_veggies_pizza', name: 'Loaded Veggies Pizza', cat: 'fast', price: 230, cal: 640, veg: 1, ...pizza(0xe6c25c, [{ n: 5, c: 0xd63b2a, r: 0.008 }, { n: 4, c: 0xf2c230, r: 0.006 }, { n: 4, c: 0x3a7d2c, r: 0.007 }, { n: 3, c: 0x1f1a14, r: 0.006 }]) },
  { id: 'margherita_pizza', name: 'Margherita Pizza', cat: 'fast', price: 200, cal: 620, veg: 1, ...pizza(0xf7efd0, [{ n: 5, c: 0xc9372c, r: 0.012 }, { n: 4, c: 0x3f8a2c, r: 0.005 }]) },
  { id: 'paneer_tikka_pizza', name: 'Paneer Tikka Pizza', cat: 'fast', price: 250, cal: 700, veg: 1, ...pizza(0xe8b560, [{ n: 5, c: 0xf3efe0, r: 0.009 }, { n: 4, c: 0xd44a1f, r: 0.008 }, { n: 3, c: 0x3a7d2c, r: 0.006 }]) },
  { id: 'sundried_pesto_pizza', name: 'Sundried Pesto Pizza', cat: 'fast', price: 260, cal: 690, veg: 1, ...pizza(0xe9c46a, [{ n: 5, c: 0x6a1f1f, r: 0.007 }, { n: 4, c: 0x1f1a14, r: 0.006 }, { n: 4, c: 0x6d9a3a, r: 0.006 }]) },
  { id: 'chicken_burger', name: 'Chicken Burger', cat: 'fast', price: 150, cal: 520, veg: 0, fam: 'burger', p: { patty: 0xd0872e }, lay: L.ring3(0.06) },
  { id: 'classic_veg_burger', name: 'Classic Veg Burger', cat: 'fast', price: 110, cal: 430, veg: 1, fam: 'burger', p: { patty: 0xb9783a }, lay: L.ring3(0.06) },
  { id: 'mushroom_cheese_burger', name: 'Mushroom and Cheese Burger', cat: 'fast', price: 140, cal: 500, veg: 1, fam: 'burger', p: { patty: 0x5a3a24, cheese: true }, lay: L.ring3(0.06) },
  { id: 'chicken_sandwich', name: 'Chicken Sandwich', cat: 'fast', price: 100, cal: 380, veg: 0, fam: 'sandwich', p: { bread: 0xf4ecda, fill: 0xe9d3a4 }, lay: L.grid22(0.2, 0.1) },
  { id: 'paneer_sandwich', name: 'Paneer Sandwich', cat: 'fast', price: 90, cal: 350, veg: 1, fam: 'sandwich', p: { bread: 0xf4ecda, fill: 0xf2efe0, green: 0x6fae3a }, lay: L.grid22(0.2, 0.1) },
  { id: 'mumbaiya_sandwich', name: 'Mumbaiya Sandwich', cat: 'fast', price: 95, cal: 360, veg: 1, fam: 'sandwich', p: { bread: 0xc08a45, fill: 0xcfae6a, green: 0x6fae3a }, lay: L.grid22(0.2, 0.1) },
  { id: 'grill_veggies_cheese_sandwich', name: 'Grill Veggies and Cheese Sandwich', cat: 'fast', price: 130, cal: 450, veg: 1, fam: 'longSandwich', p: { bun: 0xc58b46, fill: 0xf2c230, green: 0x6fae3a }, lay: L.grid13(0.085) },
  { id: 'chicken_pesto_grill_sandwich', name: 'Chicken Pesto Grill Sandwich', cat: 'fast', price: 160, cal: 520, veg: 0, fam: 'longSandwich', p: { bun: 0xc58b46, fill: 0xe9d3a4, green: 0x5b8a2c }, lay: L.grid13(0.085) },
  // ---- meals
  { id: 'butter_chicken', name: 'Butter Chicken', cat: 'meals', price: 240, cal: 520, veg: 0, ...curry(0xd9531e, 0xc3501f) },
  { id: 'chicken_handi', name: 'Chicken Handi', cat: 'meals', price: 230, cal: 500, veg: 0, ...curry(0xc2481c, 0xb8601f, { leg: true }) },
  { id: 'kadhai_chicken', name: 'Kadhai Chicken', cat: 'meals', price: 230, cal: 490, veg: 0, ...curry(0xb83a1a, 0xa5521e) },
  { id: 'kadhai_paneer', name: 'Kadhai Paneer', cat: 'meals', price: 210, cal: 470, veg: 1, ...curry(0xc9501c, 0xefe6c8) },
  { id: 'paneer_butter_masala', name: 'Paneer Butter Masala', cat: 'meals', price: 220, cal: 480, veg: 1, ...curry(0xe08a2a, 0xefe0b0) },
  { id: 'butter_chicken_combo', name: 'Butter Chicken Combo', cat: 'meals', price: 280, cal: 700, veg: 0, ...combo(0xd9531e, 0xc3501f) },
  { id: 'chicken_handi_combo', name: 'Chicken Handi Combo', cat: 'meals', price: 270, cal: 680, veg: 0, ...combo(0xc2481c, 0xb8601f) },
  { id: 'handi_paneer_combo', name: 'Handi Paneer Combo', cat: 'meals', price: 250, cal: 650, veg: 1, ...combo(0xe08a2a, 0xefe0b0) },
  { id: 'kadhai_chicken_combo', name: 'Kadhai Chicken Combo', cat: 'meals', price: 270, cal: 680, veg: 0, ...combo(0xb83a1a, 0xa5521e) },
  { id: 'aglio_olio_pasta_veg', name: 'Aglio Olio Pasta (Veg)', cat: 'meals', price: 170, cal: 480, veg: 1, ...pasta(0xe9c97a, 0x3a7d2c, false) },
  { id: 'aglio_olio_non_veg', name: 'Aglio Olio Pasta (Non Veg)', cat: 'meals', price: 210, cal: 560, veg: 0, ...pasta(0xe9c97a, 0x3a7d2c, true) },
  { id: 'basil_pesto_pasta', name: 'Basil Pesto Pasta', cat: 'meals', price: 190, cal: 520, veg: 1, ...pasta(0x8aa84a, 0x2f6b25, false) },
  { id: 'creamy_mushroom_pasta_veg', name: 'Creamy Mushroom Pasta (Veg)', cat: 'meals', price: 180, cal: 540, veg: 1, ...pasta(0xefe0b0, 0x7a5a38, false) },
  { id: 'creamy_mushroom_pasta_non_veg', name: 'Creamy Mushroom Pasta (Non Veg)', cat: 'meals', price: 220, cal: 600, veg: 0, ...pasta(0xefe0b0, 0x7a5a38, true) },
  { id: 'chicken_biryani', name: 'Chicken Biryani', cat: 'meals', price: 240, cal: 650, veg: 0, fam: 'riceBowl', p: { rice: 0xd8b25a, bits: 0x8a4a1e, top: 0xb3652a }, lay: L.ring3(0.07) },
  { id: 'veg_biryani', name: 'Veg Biryani', cat: 'meals', price: 190, cal: 560, veg: 1, fam: 'riceBowl', p: { rice: 0xe0c46e, bits: 0x4a8a35, top: 0xf4efe0 }, lay: L.ring3(0.07) },
  // ---- dairy and desserts
  { id: 'baked_yogurt', name: 'Baked Yogurt', cat: 'dairy', price: 70, cal: 180, veg: 1, fam: 'yogurt', p: {}, lay: L.ring4(0.08) },
  { id: 'fruit_pudding', name: 'Fruit Pudding', cat: 'dairy', price: 90, cal: 260, veg: 1, fam: 'parfait', p: {}, lay: L.ring6(0.066) },
  // ---- drinks
  { id: 'chocolate_shake', name: 'Chocolate Shake', cat: 'drinks', price: 130, cal: 380, veg: 1, ...shake(0x4a2813, { foam: 0xf5ede0, straw: 0xd94452 }) },
  { id: 'cold_coffee', name: 'Cold Coffee', cat: 'drinks', price: 110, cal: 260, veg: 1, ...shake(0x6b4226, { foam: 0xc79a6a, straw: 0x444444 }) },
  { id: 'strawberry_ice_cream_shake', name: 'Strawberry Ice Cream Shake', cat: 'drinks', price: 140, cal: 400, veg: 1, ...shake(0xf09aaa, { foam: 0xfbe9ee, straw: 0xcc3355, cherry: true }) },
  { id: 'pina_colada', name: 'Pina Colada', cat: 'drinks', price: 130, cal: 320, veg: 1, ...shake(0xf4f1e6, { foam: 0xffffff, straw: 0xffe066 }) },
  { id: 'pineapple_mango_smoothie', name: 'Pineapple and Mango Smoothie', cat: 'drinks', price: 120, cal: 240, veg: 1, ...shake(0xf2d35a, { straw: 0x66aa44 }) },
  { id: 'fresh_lime_soda', name: 'Fresh Lime Soda', cat: 'drinks', price: 70, cal: 90, veg: 1, ...shake(0xe8f0b0, { lime: true, straw: 0x77cc55 }) },
  { id: 'black_coffee', name: 'Black Coffee', cat: 'drinks', price: 80, cal: 10, veg: 1, fam: 'cupSaucer', p: { liquid: 0x1a0f0a }, lay: L.ring4(0.085) },
  { id: 'cappuccino', name: 'Cappuccino', cat: 'drinks', price: 110, cal: 120, veg: 1, fam: 'cupSaucer', p: { liquid: 0x7a5334, foam: 0xf0e3cc }, lay: L.ring4(0.085) },
  { id: 'mocha', name: 'Mocha', cat: 'drinks', price: 130, cal: 220, veg: 1, fam: 'cupSaucer', p: { liquid: 0x4a2a18, foam: 0xe8d6bd, choc: true }, lay: L.ring4(0.085) },
  // ---- fruit
  { id: 'papaya_salad', name: 'Papaya Salad', cat: 'fruits', price: 90, cal: 120, veg: 1, fam: 'fruitCup', p: { colors: [0xf2812c, 0xf7a04c] }, lay: L.ring6(0.066) },
  { id: 'pineapple_papaya_salad', name: 'Pineapple Papaya Salad', cat: 'fruits', price: 100, cal: 130, veg: 1, fam: 'fruitCup', p: { colors: [0xf5d442, 0xf2812c] }, lay: L.ring6(0.066) },
  { id: 'tropical_fruit_salad', name: 'Tropical Fruit Salad', cat: 'fruits', price: 110, cal: 140, veg: 1, fam: 'fruitCup', p: { colors: [0x7ac143, 0xf5d442, 0xd33a4c, 0xf4f1e0] }, lay: L.ring6(0.066) },
];

const EMOJI = { bakery: '🍰', snacks: '🥟', fast: '🍕', meals: '🍛', drinks: '🥤', fruits: '🍓', dairy: '🍮' };
const BY_FAM_EMOJI = { pizzaSlice: '🍕', burger: '🍔', sandwich: '🥪', longSandwich: '🥪', pastaPlate: '🍝', riceBowl: '🍛', curry: '🍛', comboPlate: '🍛', cupSaucer: '☕', tallGlass: '🥤', croissant: '🥐', bun: '🍞', slices: '🍞', cakeSlice: '🍰', cylCake: '🎂', samosa: '🥟', dumplings: '🥟', roll: '🌯', yogurt: '🍮', parfait: '🍨' };
const ING = { bakery: ['Flour', 'Butter', 'Sugar', 'Eggs'], snacks: ['Flour', 'Vegetables', 'Spices', 'Oil'], fast: ['Flour', 'Cheese', 'Vegetables', 'Sauce'], meals: ['Spices', 'Cream', 'Tomato', 'Onion'], drinks: ['Milk', 'Ice', 'Sugar'], fruits: ['Fresh fruit'], dairy: ['Milk', 'Sugar'] };
const COLORS = { bakery: [0xE8B27A, 0x8C5A32], snacks: [0xD9923E, 0x8C5A2B], fast: [0xE8A93C, 0xC0392B], meals: [0xD9531E, 0xF0E0B0], drinks: [0x8A5A3A, 0xF0E6D0], fruits: [0xF2812C, 0x7AC143], dairy: [0xF2EBDA, 0xB3122A] };

// ---------------------------------------------------------------- build
// dishes served in their own vessel stand on the shelf directly, no plate under them
const plateBase = () => readGlbParts(path.join(PARTS, 'plate.glb'));
const NO_PLATE = new Set(['curry', 'riceBowl', 'yogurt', 'tallGlass', 'cupSaucer', 'fruitCup', 'parfait', 'dumplings', 'pastaPlate', 'comboPlate']);
const N_UNITS = { pastaPlate: 2, comboPlate: 2, dumplings: 3 };
// the part of each family that gets the real photo (a patch cropped from the product photo)
const PHOTO_PARTS = { cakeSlice: /^layer/, pizzaSlice: /^cheese/, curry: /^sauce/, pastaPlate: /^(mound|pasta)/, riceBowl: /^rice/, comboPlate: /^roti/, sandwich: /^ff/, longSandwich: /^(bottom|topbun)/, tallGlass: /^drink/, cupSaucer: /^coffee/, fruitCup: /^fruit/, bun: /^bun/, slices: /^crumb/, muffinLike: /^top/, chocBall: /^ball/, patty: /^top/, samosa: /^samosa/, roll: /^roll/, croquette: /^croq/, poppers: /^balls/, dumplings: /^dumplings/, layeredBlock: /^band/, cylCake: /^body/, burger: /^patty/, croissant: /^(seg|glaze)/ };
const TEXDIR = path.join(__dirname, 'menu_textures');
const texBuf = (id) => { const f = path.join(TEXDIR, id + '.png'); return fs.existsSync(f) ? fs.readFileSync(f) : null; };
// every triangle gets its own vertices and planar uv (floor-like faces by x/z, walls by x|z and y)
function planar(g, size) {
  const o = new K.Geo();
  for (let t = 0; t < g.i.length; t += 3) {
    const v = [0, 1, 2].map((k) => g.i[t + k] * 3).map((q) => [g.p[q], g.p[q + 1], g.p[q + 2]]);
    const ux = v[1][0] - v[0][0], uy = v[1][1] - v[0][1], uz = v[1][2] - v[0][2], wx = v[2][0] - v[0][0], wy = v[2][1] - v[0][1], wz = v[2][2] - v[0][2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const base = o.n;
    for (const q of v) { o.p.push(...q); o.uv.push(Math.abs(ny) > 0.6 ? q[0] / size + 0.5 : (q[0] * Math.abs(nz) + q[2] * Math.abs(nx)) / size + 0.5, Math.abs(ny) > 0.6 ? q[2] / size + 0.5 : q[1] / size + 0.5); }
    o.i.push(base, base + 1, base + 2);
  }
  return o;
}
function photoize(parts, item) {
  const re = PHOTO_PARTS[item.fam], tex = texBuf(item.id);
  if (!re || !tex) return parts;
  return parts.map((q) => (re.test(q.name) ? { ...q, geo: planar(q.geo, 0.075), smooth: true, mat: { color: [1, 1, 1], rough: Math.max(q.mat.rough, 0.55), metal: 0, tex, key: 'photo_' + item.id } } : q));
}
function unitParts(item) {
  if (item.fam === 'donut') return donutDough(item.id, hx(item.glaze))();
  return photoize(F[item.fam](item.p), item);
}
function bounds(parts) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; let rad = 0;
  for (const p of parts) for (let k = 0; k < p.geo.p.length; k += 3) { for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.geo.p[k + c]); mx[c] = Math.max(mx[c], p.geo.p[k + c]); } rad = Math.max(rad, Math.hypot(p.geo.p[k], p.geo.p[k + 2])); }
  return { mn, mx, rad };
}
const ZONE = (i) => {
  if (i.cat === 'fast') return 'fast';
  if (i.cat === 'meals') return 'meals';
  if (['drinks', 'fruits', 'dairy'].includes(i.cat)) return 'drinks';
  if (i.cat === 'snacks' || i.id === 'coconut_cookies') return 'cookies';
  if (['bread', 'bun', 'rusk', 'chocolate_croissant', 'chocolate_ball', 'chocolate_muffin', 'milk_donut'].includes(i.id)) return 'bakes';
  return 'cakes';
};
const manifest = [];
for (const item of MENU) {
  const unit = unitParts(item), noPlate = NO_PLATE.has(item.fam);
  let lay = item.lay;
  if (noPlate) { // a tidy grid of the vessels, sized from the vessel itself
    const ub = bounds(unit), n = N_UNITS[item.fam] || 4, w = ub.mx[0] - ub.mn[0] + 0.025, d = ub.mx[2] - ub.mn[2] + 0.025, cols = n <= 3 ? n : Math.ceil(Math.sqrt(n));
    lay = grid(cols, Math.ceil(n / cols), w, d).slice(0, n);
  }
  const out = [], placed = [];
  lay.forEach((sl, k) => {
    for (const q of unit) {
      const geo = pose(cloneGeo(q.geo), { tx: sl.x, ty: sl.y || 0, tz: sl.z, yaw: sl.yaw ?? k * 2.4, rx: sl.rx || 0, rz: sl.rz || 0 });
      placed.push({ name: `unit${k + 1}_${q.name}`, mat: q.mat, geo, smooth: q.smooth });
    }
  });
  const b = bounds(placed);
  let sc = 1, top = 0, width;
  if (noPlate) { width = +(b.mx[0] - b.mn[0] + 0.02).toFixed(3); out.push(...placed); }
  else {
    sc = Math.max(0.8, Math.round((b.rad / PLATE_FLAT) * 20 + 0.5) / 20); top = PLATE_TOP * sc; width = +(2 * 0.13 * sc).toFixed(3);
    for (const p of plateBase()) { for (let k = 0; k < p.geo.p.length; k++) p.geo.p[k] *= sc; out.push({ ...p, name: 'plate', smooth: true }); }
    for (const p of placed) { for (let k = 1; k < p.geo.p.length; k += 3) p.geo.p[k] += top; out.push(p); }
  }
  const hgt = b.mx[1] + top;
  writeParts(path.join(OUT, item.id + '.glb'), item.id, out);
  manifest.push({ item, units: lay.length, width, halfH: +(hgt / 2 + 0.01).toFixed(3), zone: ZONE(item), noPlate });
}

// ---------------------------------------------------------------- generated Dart
const emoji = (m) => BY_FAM_EMOJI[m.item.fam] || EMOJI[m.item.cat];
const q = (s) => s.replace(/'/g, "\\'");
let prod = `// GENERATED by tool/gen_menu_glb.js. Do not edit by hand.
// Each product is shown as a plate in assets/models/showcase/<id>.glb whose unit count equals its stock.
const menuProducts = <Map<String, dynamic>>[\n`;
for (const m of manifest) {
  const i = m.item, [c1, c2] = COLORS[i.cat];
  prod += `  {
    'id': '${i.id}',
    'name': '${q(i.name)}',
    'categoryId': '${i.cat}',
    'emoji': '${emoji(m)}',
    'price': ${i.price},
    'calories': ${i.cal},
    'stock': ${m.units},
    'kind': 'tub',
    'color': 0x${c1.toString(16).toUpperCase()},
    'accent': 0x${c2.toString(16).toUpperCase()},
    'isVeg': ${i.veg ? 'true' : 'false'},
    'displayModel': '${i.id}',
    'description': '${q(i.name)}, freshly prepared and served from the counter.',
    'ingredients': [${ING[i.cat].map((x) => `'${x}'`).join(', ')}],
  },\n`;
}
prod += '];\n';
fs.writeFileSync(path.join(ROOT, 'lib', 'features', 'store', 'data', 'datasources', 'menu_products.dart'), prod);

let pcs = `// GENERATED by tool/gen_menu_glb.js. Do not edit by hand.
import 'showcase_pieces.dart';

/// Models of the generated menu items (assets/models/showcase/NAME.glb).
const menuModelNames = <String>[\n${manifest.map((m) => `  '${m.item.id}',\n`).join('')}];

/// Sorted into the counter sections of showcaseSections by zone.
const menuPieces = <ShowcasePiece>[\n${manifest.map((m) => `  ShowcasePiece('${m.item.id}', '${m.item.id}', '${m.zone}', 1.0),\n`).join('')}];

const menuShowcaseDims = <String, (double, double)>{\n${manifest.map((m) => `  '${m.item.id}': (${m.width}, ${m.halfH}),\n`).join('')}};
`;
fs.writeFileSync(path.join(ROOT, 'lib', 'features', 'store', 'presentation', 'scene', 'menu_pieces.dart'), pcs);
console.log(manifest.length, 'items;', Object.entries(manifest.reduce((o, m) => ((o[m.zone] = (o[m.zone] || 0) + m.width), o), {})).map(([k, v]) => k + ' ' + v.toFixed(2) + 'm').join(', '));
