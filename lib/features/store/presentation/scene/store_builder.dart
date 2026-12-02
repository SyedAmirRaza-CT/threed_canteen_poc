import 'dart:math' as math;
import 'dart:typed_data';

import 'package:three_js/three_js.dart' as three;

import '../../../../core/theme/app_colors.dart';
import '../../domain/entities/category.dart';
import '../../domain/entities/product.dart';
import '../providers/store_provider.dart';
import 'model_library.dart';
import 'product_package.dart';
import 'scene_config.dart';
import 'showcase_all.dart';
import 'showcase_pieces.dart';
import 'scene_kit.dart';
import 'scene_textures.dart';

/// A rectangle the shopper cannot walk into (x/z, metres).
class Collider {
  const Collider(this.minX, this.maxX, this.minZ, this.maxZ);
  final double minX, maxX, minZ, maxZ;
}

/// One side of a shelf unit holding one category.
class ShelfFace {
  const ShelfFace(this.category, this.x, this.side, this.unitX);
  final Category category;
  final double x; // centre of the boards on this face
  final int side; // +1 faces +x, -1 faces -x
  final double unitX; // x of the unit's back panel
}

class ProductSpot {
  const ProductSpot(
    this.product,
    this.position,
    this.side, {
    this.faceZ = false,
  });
  final Product product;
  final three.Vector3 position;
  final int side;

  /// True for counter items that face the shopper along +z (not a shelf face).
  final bool faceZ;
}

/// All shelf copies of one product (one InstancedMesh). A copy can be hidden
/// when the shopper picks it up and shown again when it is put back.
class ProductGroup {
  ProductGroup(this.mesh, this.spots, this.per)
    : _base = Float32List.fromList(
        List<double>.from(mesh.instanceMatrix!.array),
      );

  final three.InstancedMesh mesh;
  final List<ProductSpot> spots;

  /// Instances per spot (fruit is drawn as a small pile of spheres).
  final int per;
  final Float32List _base;

  /// Spots currently picked up, in the order they were taken.
  final List<int> hidden = [];

  void setHidden(int spot, bool hide) {
    final arr = mesh.instanceMatrix!.array;
    for (var k = 0; k < per; k++) {
      final o = (spot * per + k) * 16;
      if (hide) {
        for (var i = 0; i < 12; i++) {
          arr[o + i] = 0.0; // collapse to a point
        }
      } else {
        for (var i = 0; i < 12; i++) {
          arr[o + i] = _base[o + i];
        }
      }
    }
    mesh.instanceMatrix!.needsUpdate = true;
  }
}

/// The units of one plated display. The whole plate is a few merged meshes whose
/// vertices carry a `_unit` number (1, 2, 3...), so a plate with 15 pieces is
/// still only a handful of draw calls. Buying stock hides the highest units by
/// collapsing their vertices to a point; putting them back restores them.
class DisplayStock {
  final List<_StockMesh> _meshes = [];
  int unitCount = 0;
  int _want = 1 << 30;

  /// Picks the stock meshes out of a freshly loaded plate model.
  void addModel(three.Object3D root) {
    root.traverse((o) {
      if (o is! three.Mesh) return;
      final g = o.geometry;
      final unit = g?.attributes['_unit'];
      final pos = g?.attributes['position'];
      if (g == null || unit == null || pos == null) return;
      final n = unit.count;
      final ids = Int32List(n);
      for (var i = 0; i < n; i++) {
        ids[i] = unit.array[i].round();
        if (ids[i] > unitCount) unitCount = ids[i];
      }
      final orig = Float32List(n * 3);
      for (var i = 0; i < n * 3; i++) {
        orig[i] = pos.array[i].toDouble();
      }
      _meshes.add(_StockMesh(pos, ids, orig));
    });
    _apply();
  }

  /// Shows only the first [count] units.
  void setVisibleCount(int count) {
    if (count == _want) return;
    _want = count;
    _apply();
  }

  void _apply() {
    for (final m in _meshes) {
      final arr = m.pos.array;
      for (var v = 0; v < m.ids.length; v++) {
        final hide = m.ids[v] > _want;
        for (var k = 0; k < 3; k++) {
          arr[v * 3 + k] = hide ? 0.0 : m.orig[v * 3 + k];
        }
      }
      m.pos.needsUpdate = true;
    }
  }
}

class _StockMesh {
  _StockMesh(this.pos, this.ids, this.orig);
  final three.BufferAttribute pos;
  final Int32List ids;
  final Float32List orig;
}

/// A standalone object (tree, bench, plant, planter...) that can be selected.
class SceneObject {
  SceneObject(this.id, this.kind, this.node, {this.template});
  final String id;
  final String kind;
  final three.Object3D node;

  /// For a display model that stands for a product: the GLB model name.
  final String? template;
}

/// One ceiling lamp with its own ON/OFF state: bulb glow, light cone and the
/// pool of light on the floor are switched together.
class LampObject {
  LampObject(
    this.id,
    this.label,
    this.node,
    this.bulb,
    this.cone,
    this.pool, {
    this.onColor = 0xFFD9A0,
    this.offColor = 0x4A4036,
  });
  final int id;

  /// Name shown when the lamp is tapped.
  final String label;
  final three.Object3D node;
  final three.MeshBasicMaterial bulb;
  final three.Object3D? cone;
  final three.Object3D? pool;

  /// Bulb colour when the lamp is on / off.
  final int onColor, offColor;
  bool on = true;

  void setOn(bool value) {
    on = value;
    bulb.color.setFromHex32(value ? onColor : offColor);
    cone?.visible = value;
    pool?.visible = value;
  }
}

/// Everything the scene controller needs to know about the built world.
class StoreBuild {
  StoreBuild(this.root);
  final three.Group root;
  final List<SceneObject> objects = [];
  final List<LampObject> lamps = [];

  /// GLB models by name, for things the scene clones later (the showcase).
  final Map<String, three.Object3D> templates = {};
  final List<three.Object3D> doors = [];
  final List<ShelfFace> faces = [];
  final List<Collider> colliders = [];
  final Map<String, ProductGroup> groups = {};

  /// Plated display models by product id; their units come off as stock is bought.
  final Map<String, DisplayStock> displays = {};

  /// Counter displays whose GLB is loaded only when the shopper is near.
  final List<LazyShowcase> lazy = [];
}

/// A counter display that stands empty until its model is loaded.
class LazyShowcase {
  LazyShowcase(this.model, this.holder, this.attach);

  /// GLB name (also the key in [ModelLibrary]).
  final String model;
  final three.Object3D holder;

  /// Puts a styled clone of the loaded model into [holder].
  final void Function(three.Object3D src) attach;
  bool started = false;
  bool loaded = false;
}

class _Place {
  _Place(
    this.product,
    this.x,
    this.y,
    this.z,
    this.side, {
    this.faceZ = false,
    this.tilt = 0,
  });
  final Product product;
  final double x, y, z;
  final int side;
  final bool faceZ;

  /// Tips the package back (its top towards the front) by this angle.
  final double tilt;
}

/// Builds the static store: floor, walls, gate, shelves, fridges, plants, products.
/// Look: warm oak and walnut with black metal accents and warm pendant lamps.
class StoreBuilder {
  StoreBuilder(this.catalog, this.textures, {this.models});
  final StoreCatalog catalog;
  final SceneTextures textures;

  /// GLB models (null or missing entries fall back to code-built shapes).
  final ModelLibrary? models;

  /// One shelf face (face looks to +x).
  three.Object3D? get shelfModel => models?.models['shelf_half'];

  /// While true, [_add] builds meshes but does not put them in the scene (the
  /// GLB version of that part is shown instead). Used for parts that still need
  /// the surrounding code for colliders, product spots and so on.
  bool _skipVisuals = false;

  bool _gateGlb = false;

  /// Makes [node] a selectable object: taps on it report [id].
  void _register(
    String kind,
    String id,
    three.Object3D node, {
    String? template,
  }) {
    node.name = 'obj:$id';
    _out.objects.add(SceneObject(id, kind, node, template: template));
  }

  /// Adds a clone of a GLB model, swapping its named placeholder materials
  /// ('oak', 'walnut', 'shirt') for the store's own.
  three.Object3D _addModel(
    three.Object3D src, {
    int? shirt,
    three.Material? pot,
  }) {
    final m = _cloneModel(src, shirt: shirt, pot: pot);
    _root.add(m);
    return m;
  }

  /// Clone of [src] with the store's materials, not yet added to the scene.
  three.Object3D _cloneModel(
    three.Object3D src, {
    int? shirt,
    three.Material? pot,
  }) {
    final m = src.clone(true);
    m.traverse((o) {
      if (o is three.Mesh) {
        final mat = o.material;
        if (mat is three.MeshStandardMaterial) mat.map?.anisotropy = 8;
        switch (o.material?.name) {
          case 'oak':
            o.material = _oak;
          case 'walnut':
            o.material = _walnut;
          case 'shirt':
            if (shirt != null) o.material = SceneKit.mat(shirt);
          case 'pot':
            if (pot != null) o.material = pot;
        }
      }
    });
    return m;
  }

  /// A solid ramp [w] wide and [d] deep: 1 cm thick at the front (+z), [rise]
  /// higher at the back, base flat on y = 0, centred on x and z.
  three.BufferGeometry _wedge(double w, double d, double rise) {
    final g = three.BoxGeometry(w, 1, d);
    final arr = g.getAttributeFromString('position').array;
    for (var i = 0; i < arr.length; i += 3) {
      final top = arr[i + 1] > 0;
      final z = arr[i + 2].toDouble();
      arr[i + 1] = top ? 0.012 + rise * (0.5 - z / d) : 0.0;
    }
    g.computeVertexNormals();
    return g;
  }

  late final StoreBuild _out;
  final List<_Place> _places = [];
  final Map<String, List<List<double>>> _tags = {}; // productId -> [x, y, z]
  final Map<String, List<List<double>>> _tagsZ = {}; // counter tags facing +z
  three.Group get _root => _out.root;

  late final three.Material _oak = _wood(textures.oak);
  late final three.Material _walnut = _wood(textures.walnut, 0.6);

  three.Material _wood(three.Texture t, [double rough = 0.55]) =>
      three.MeshStandardMaterial({
        three.MaterialProperty.map: t,
        three.MaterialProperty.roughness: rough,
      });

  Future<StoreBuild> build() async {
    _out = StoreBuild(three.Group());
    _out.templates.addAll(models?.models ?? const {});
    _outside();
    _shell();
    _lamps();
    _environment();
    _gate();
    if (SceneConfig.showAisles) _fridges();
    _serviceCounter();
    _counterWings();
    _counter();
    _plants();
    if (SceneConfig.showAisles) _shelves();
    if (SceneConfig.showWallDisplays) _wallDisplays();
    await _buildProducts();
    return _out;
  }

  three.Mesh _add(
    three.BufferGeometry g,
    three.Material m,
    double x,
    double y,
    double z, {
    String? name,
    bool always = false,
  }) {
    final mesh = SceneKit.mesh(g, m, x: x, y: y, z: z);
    if (name != null) mesh.name = name;
    if (!_skipVisuals || always) _root.add(mesh);
    return mesh;
  }

  // ---- outside -----------------------------------------------------------
  void _outside() {
    final m = models?.models;
    final ground = m?['outside_ground'];
    final tree = m?['tree'];
    final planter = m?['planter'];
    if (ground == null || tree == null || planter == null) {
      _outsideBoxes(); // code-built fallback
      return;
    }
    _addModel(ground);
    var n = 0;
    for (final t in const [
      [-10.0, 10.0],
      [10.0, 10.0],
      [-13.0, 15.0],
      [13.0, 15.0],
      [-9.0, 21.0],
      [9.0, 21.0],
      [-16.0, 5.0],
      [16.0, 5.0],
    ]) {
      final o = _addModel(tree)..position.setValues(t[0], 0, t[1]);
      _register('tree', 'tree_${++n}', o);
    }
    // planters with shrubs flanking the door
    for (final x in const [-3.8, 3.8]) {
      final o = _addModel(planter)
        ..position.setValues(x, 0, SceneConfig.frontZ + 1.3);
      _register('planter', x < 0 ? 'planter_left' : 'planter_right', o);
    }
    // benches on the plaza, turned towards the path
    final bench = m?['bench'];
    if (bench != null) {
      final left = _addModel(bench)
        ..position.setValues(-6.5, 0, 12)
        ..rotation.y = math.pi / 2;
      _register('bench', 'bench_1', left);
      final right = _addModel(bench)
        ..position.setValues(6.5, 0, 12)
        ..rotation.y = -math.pi / 2;
      _register('bench', 'bench_2', right);
    }
  }

  void _outsideBoxes() {
    final ground = _add(
      SceneKit.plane(160, 160),
      SceneKit.mat(AppColors.groundOutside, roughness: 1),
      0,
      -0.03,
      0,
      name: 'ground',
    );
    ground.rotation.x = -1.5708;
    final plaza = _add(
      SceneKit.plane(30, 16),
      SceneKit.mat(AppColors.plaza, roughness: 0.9),
      0,
      -0.01,
      15,
      name: 'ground',
    );
    plaza.rotation.x = -1.5708;
    final path = _add(
      SceneKit.plane(5.0, 16),
      SceneKit.mat(AppColors.aisleRunner, roughness: 0.9),
      0,
      0.0,
      14,
      name: 'ground',
    );
    path.rotation.x = -1.5708;
    final trunk = SceneKit.mat(AppColors.trunk);
    for (final t in const [
      [-10.0, 10.0],
      [10.0, 10.0],
      [-13.0, 15.0],
      [13.0, 15.0],
      [-9.0, 21.0],
      [9.0, 21.0],
      [-16.0, 5.0],
      [16.0, 5.0],
    ]) {
      _add(SceneKit.cyl(0.22, 0.28, 2.4), trunk, t[0], 1.2, t[1]);
      _add(
        SceneKit.sphere(1.5, 12),
        SceneKit.mat(AppColors.leaves, roughness: 1),
        t[0],
        3.3,
        t[1],
      );
      _add(
        SceneKit.sphere(1.1, 12),
        SceneKit.mat(0x4A8B49, roughness: 1),
        t[0] + 0.5,
        4.2,
        t[1] - 0.3,
      );
      _add(
        SceneKit.sphere(0.9, 12),
        SceneKit.mat(0x366F38, roughness: 1),
        t[0] - 0.6,
        3.9,
        t[1] + 0.4,
      );
    }
    // wooden planters with shrubs flanking the door
    for (final x in const [-3.8, 3.8]) {
      _add(
        SceneKit.box(1.2, 0.6, 1.2),
        _walnut,
        x,
        0.3,
        SceneConfig.frontZ + 1.3,
      );
      for (final o in const [
        [0.0, 0.0, 0.5],
        [-0.3, 0.1, 0.38],
        [0.3, -0.1, 0.4],
      ]) {
        _add(
          SceneKit.sphere(o[2], 10),
          SceneKit.mat(AppColors.leaves, roughness: 1),
          x + o[0],
          0.85 + o[2] * 0.5,
          SceneConfig.frontZ + 1.3 + o[1],
        );
      }
    }
  }

  // ---- building shell ----------------------------------------------------
  void _shell() {
    const w = SceneConfig.halfWidth;
    const h = SceneConfig.wallHeight;
    const depth = SceneConfig.frontZ - SceneConfig.backZ;
    const cz = (SceneConfig.frontZ + SceneConfig.backZ) / 2;
    // with the café environment models the walls and ceiling are cream white
    final envReady = models?.models['floor_herringbone'] != null;
    final wallMat = SceneKit.mat(
      envReady ? 0xEDCEB4 : AppColors.wall,
      roughness: 0.95,
    );

    if (envReady) {
      _addModel(models!.models['floor_herringbone']!); // herringbone parquet
    } else {
      // wood plank floor (one texture covers 1.2 m: planks 30 cm wide, running to the back)
      textures.floor.repeat.setValues(w * 2 / 1.2, depth / 1.2);
      final floorMat = three.MeshStandardMaterial({
        three.MaterialProperty.map: textures.floor,
        three.MaterialProperty.roughness: 0.5,
      });
      final floor = _add(
        SceneKit.plane(w * 2, depth),
        floorMat,
        0,
        0.0,
        cz,
        name: 'floor',
      );
      floor.rotation.x = -1.5708;
    }

    _add(SceneKit.box(0.3, h, depth + 0.3), wallMat, -w - 0.15, h / 2, cz);
    _add(SceneKit.box(0.3, h, depth + 0.3), wallMat, w + 0.15, h / 2, cz);
    _add(
      SceneKit.box(w * 2 + 0.6, h, 0.3),
      wallMat,
      0,
      h / 2,
      SceneConfig.backZ - 0.15,
    );
    // modern storefront: wood-slat base, big black-framed glass windows, plaster band above
    const half = SceneConfig.gateHalfWidth;
    const fz = SceneConfig.frontZ + 0.15;
    textures.slats.repeat.setValues(14, 1);
    final facadeWood = _wood(textures.slats, 0.65);
    final blackFrame = SceneKit.mat(
      AppColors.metalBlack,
      roughness: 0.4,
      metalness: 0.5,
    );
    final windowGlass = SceneKit.glass(AppColors.glass, 0.22);
    for (final sd in const [-1.0, 1.0]) {
      const winW = w - half; // 8 m of facade each side of the door
      final cx = sd * (half + winW / 2);
      _add(SceneKit.box(winW, 0.9, 0.3), facadeWood, cx, 0.45, fz); // wood base
      _add(SceneKit.box(winW, 1.6, 0.3), wallMat, cx, 3.8, fz); // plaster band
      _add(
        SceneKit.box(winW, 2.1, 0.03),
        windowGlass,
        cx,
        1.95,
        fz,
      ); // window glass
      for (var k = 0; k <= 4; k++) {
        _add(
          SceneKit.box(0.1, 2.1, 0.12),
          blackFrame,
          sd * (half + winW * k / 4),
          1.95,
          fz,
        ); // mullions
      }
      _add(SceneKit.box(winW, 0.1, 0.12), blackFrame, cx, 1.95, fz); // transom
    }
    _add(
      SceneKit.box(half * 2, h - 3.4, 0.3),
      wallMat,
      0,
      3.4 + (h - 3.4) / 2,
      fz,
    );
    // dark awning over the whole front with warm downlights
    _add(
      SceneKit.box(w * 2 + 0.6, 0.1, 1.6),
      blackFrame,
      0,
      3.7,
      SceneConfig.frontZ + 1.0,
    );
    final spots = three.InstancedMesh(
      SceneKit.sphere(0.06, 8),
      SceneKit.basic(AppColors.lampWarm),
      11,
    );
    final sm = three.Matrix4();
    for (var i = 0; i < 11; i++) {
      sm.makeTranslation(-10.0 + i * 2.0, 3.63, SceneConfig.frontZ + 1.2);
      spots.setMatrixAt(i, sm);
    }
    spots.frustumCulled = false;
    spots.instanceMatrix!.needsUpdate = true;
    _root.add(spots);
    // oak benches on the pavement
    for (final bx in const [-6.5, 6.5]) {
      _add(
        SceneKit.box(1.8, 0.08, 0.5),
        _oak,
        bx,
        0.46,
        SceneConfig.frontZ + 3.0,
      );
      for (final lx in const [-0.7, 0.7]) {
        _add(
          SceneKit.box(0.06, 0.44, 0.44),
          blackFrame,
          bx + lx,
          0.22,
          SceneConfig.frontZ + 3.0,
        );
      }
    }

    // vertical wood-slat cladding on the side walls (lower 2.5 m) with a brass line
    textures.slats.repeat.setValues(14, 1);
    final slats = _wood(textures.slats, 0.65);
    final brass = SceneKit.mat(AppColors.brass, metalness: 0.7, roughness: 0.3);
    if (!envReady) {
      for (final s in const [-1.0, 1.0]) {
        _add(SceneKit.box(0.06, 2.5, depth), slats, s * (w - 0.03), 1.25, cz);
        _add(SceneKit.box(0.08, 0.03, depth), brass, s * (w - 0.04), 2.52, cz);
      }
    }
    final skirt = SceneKit.mat(AppColors.skirting);
    _add(
      SceneKit.box(w * 2, 0.12, 0.05),
      skirt,
      0,
      0.06,
      SceneConfig.backZ + 0.025,
    );

    // back wall: wood slat feature panel above the fridges with a sign
    _add(
      SceneKit.box(w * 2, 1.5, 0.08),
      slats,
      0,
      3.85,
      SceneConfig.backZ + 0.04,
    );
    final three.Texture? fresh = null; // replaced by the menu screens
    if (fresh != null) {
      _add(
        SceneKit.plane(7.0, 1.0),
        three.MeshBasicMaterial({three.MaterialProperty.map: fresh}),
        0,
        3.85,
        SceneConfig.backZ + 0.1,
      );
    }

    // dark ceiling with oak beams and warm pendant lamps (instanced)
    final ceilingModel = models?.models['ceiling'];
    if (ceilingModel != null) {
      _addModel(ceilingModel); // cream ceiling with downlights
      // the two ceiling cassette air conditioners (each is its own selectable object)
      final ac = models?.models['ac_cassette'];
      if (ac != null) {
        var n = 0;
        for (final p in const [
          [-4.5, 1.8],
          [4.5, -3.2],
        ]) {
          final o = _addModel(ac)..position.setValues(p[0], h, p[1]);
          _register('ac', 'ac_${++n}', o);
        }
      }
    } else {
      _add(
        SceneKit.box(w * 2 + 0.6, 0.2, depth + 0.6),
        SceneKit.mat(AppColors.ceiling, roughness: 1),
        0,
        h + 0.1,
        cz,
      );
      for (final z in const [-10.0, -6.0, -2.0, 2.0, 5.0]) {
        _add(SceneKit.box(w * 2, 0.22, 0.3), _oak, 0, h - 0.11, z);
      }
    }
  }

  // ---- café environment: wallpaper, windows, curtains, seating -----------
  /// Dining areas in the free corners of the shop plus the wall treatment, as in
  /// the reference photo. Every piece is its own GLB clone and selectable.
  void _environment() {
    final m = models?.models;
    if (m == null) return;
    final counts = <String, int>{};
    three.Object3D? place(
      String modelName,
      String kind,
      double x,
      double z,
      double yaw, {
      double halfX = 0,
      double halfZ = 0,
      double wallX = 0,
    }) {
      final src = m[modelName];
      if (src == null) return null;
      final o = _addModel(src)
        ..position.setValues(x, 0, z)
        ..rotation.y = yaw;
      final n = counts[kind] = (counts[kind] ?? 0) + 1;
      _register(kind, '${kind}_$n', o);
      if (halfX > 0 && halfZ > 0) {
        _out.colliders.add(
          Collider(x + wallX - halfX, x + wallX + halfX, z - halfZ, z + halfZ),
        );
      }
      return o;
    }

    final paper = m['wallpaper_wall'];
    if (paper != null) _addModel(paper); // botanical wallpaper, right wall

    // windows with sheer curtains along the whole left wall
    for (final z in const [-10.2, -7.7, -5.2, -2.7, -0.2, 2.3]) {
      place('window', 'window', -9.98, z, math.pi / 2);
    }
    for (final z in const [-11.2, -8.95, -6.45, -3.95, -1.45, 1.05, 3.4]) {
      place('curtain', 'curtain', -9.93, z, math.pi / 2);
    }

    // a round table with chairs set around it, each turned towards the table
    void roundSet(double x, double z, List<double> angles) {
      place('table_round', 'table', x, z, 0, halfX: 0.46, halfZ: 0.46);
      for (final a in angles) {
        final cx = x + 0.78 * math.cos(a), cz = z + 0.78 * math.sin(a);
        place(
          'chair_green',
          'chair',
          cx,
          cz,
          math.atan2(-math.cos(a), -math.sin(a)),
          halfX: 0.3,
          halfZ: 0.3,
        );
      }
    }

    // sofas down the right wall, as in the reference photo: a square table and chair in
    // front of the first four, a round table with two chairs in front of the last three
    for (var i = 0; i < 7; i++) {
      final z = -7.6 + i * 1.5;
      place(
        'booth_sofa',
        'sofa',
        9.58,
        z,
        -math.pi / 2,
        halfX: 0.4,
        halfZ: 0.76,
      );
      if (i < 4) {
        place('table_square', 'table', 8.35, z, 0, halfX: 0.4, halfZ: 0.4);
        place(
          'chair_green',
          'chair',
          7.55,
          z,
          math.pi / 2,
          halfX: 0.3,
          halfZ: 0.3,
        );
      } else {
        roundSet(8.35, z, const [math.pi - 0.5, math.pi + 0.5]);
      }
    }
    // small tables by the windows, a chair on each side
    for (final z in const [-6.0, -3.0, 0.0, 3.0]) {
      place('table_square', 'table', -8.2, z, 0, halfX: 0.4, halfZ: 0.4);
      place(
        'chair_green',
        'chair',
        -9.05,
        z,
        math.pi / 2,
        halfX: 0.3,
        halfZ: 0.3,
      );
      place(
        'chair_green',
        'chair',
        -7.35,
        z,
        -math.pi / 2,
        halfX: 0.3,
        halfZ: 0.3,
      );
    }
    // round oak tables with chairs in the four corners of the hall; the middle stays open
    roundSet(-5.5, 2.4, const [0.5, 2.6, 4.7]);
    roundSet(5.5, 0.8, const [0.5, 2.6, 4.7]);

    // blue 19 L water dispenser by the entrance
    place('water_dispenser', 'dispenser', -8.2, 5.0, 0, halfX: 0.2, halfZ: 0.2);
  }

  // ---- lamps: each one is its own clickable object ------------------------
  void _lamps() {
    final glowTex = SceneTextures.radialGlow();
    const h = SceneConfig.wallHeight;
    var id = 0;
    // ceiling pendants: opal globes and brass bells in turn (the café look)
    final globe = models?.models['pendant_globe'];
    final bell = models?.models['pendant_cone'];
    final classic = models?.models['lamp'];
    var k = 0;
    for (final x in const [-6.35, 0.0, 6.35]) {
      for (final z in const [-8.0, -4.0, 0.0, 3.0]) {
        if (x.abs() < 1 && z < -6) continue;
        id++;
        k++;
        final isGlobe = globe != null && (bell == null || k.isOdd);
        _addLamp(
          id: id,
          label: 'Lamp $id',
          model: isGlobe ? globe : (bell ?? classic),
          fallback: () => _lampBoxes(copper: false),
          x: x,
          y: h,
          z: z,
          coneBottom: 0.7,
          coneHeight: 1.6,
          coneY: (isGlobe || bell != null) ? -2.1 : -1.9,
          pool: glowTex,
          onColor: isGlobe ? 0xFFF3DC : 0xFFD9A0,
          offColor: isGlobe ? 0x8F8B84 : 0x4A4036,
        );
      }
    }
    // copper pendants over the service counter
    final counterModel = models?.models['counter_lamp'];
    var n = 0;
    for (final x in const [-4.2, -2.1, 0.0, 2.1, 4.2]) {
      id++;
      n++;
      _addLamp(
        id: id,
        label: 'Counter lamp $n',
        model: counterModel,
        fallback: () => _lampBoxes(copper: true),
        x: x,
        y: h,
        z: SceneConfig.counterZ,
        coneBottom: 0.55,
        coneHeight: 1.0,
        coneY: -2.2,
      );
    }
    // pendants over the dining tables
    var t = 0;
    for (final e in const [
      [8.35, -6.5],
      [8.35, -1.5],
      [-8.2, -4.5],
      [-8.2, -1.5],
      [5.5, 0.8],
      [-5.5, 2.4],
    ]) {
      id++;
      t++;
      _addLamp(
        id: id,
        label: 'Table lamp $t',
        model: globe ?? bell ?? classic,
        fallback: () => _lampBoxes(copper: false),
        x: e[0],
        y: h,
        z: e[1],
        coneBottom: 0.6,
        coneHeight: 1.3,
        coneY: -1.95,
        pool: glowTex,
        onColor: 0xFFF3DC,
        offColor: 0x8F8B84,
      );
    }
    // black linear LED bars running down the room
    final linear = models?.models['linear_light'];
    if (linear != null) {
      var n2 = 0;
      for (final x in const [-1.5, 1.5]) {
        for (final z in const [-8.5, -3.5, 1.5]) {
          id++;
          n2++;
          _addLamp(
            id: id,
            label: 'Light bar $n2',
            model: linear,
            fallback: () => three.Group(),
            x: x,
            y: h,
            z: z,
            coneBottom: 0,
            coneHeight: 0,
            coneY: 0,
            onColor: 0xFFFFFF,
            offColor: 0x6B6B6B,
            yaw: math.pi / 2,
          );
        }
      }
    }
  }

  void _addLamp({
    required int id,
    required String label,
    required three.Object3D? model,
    required three.Object3D Function() fallback,
    required double x,
    required double y,
    required double z,
    required double coneBottom,
    required double coneHeight,
    required double coneY,
    three.Texture? pool,
    int onColor = 0xFFD9A0,
    int offColor = 0x4A4036,
    double yaw = 0,
  }) {
    final g = model != null ? model.clone(true) : fallback();
    g.name = 'lamp:$id';
    g.position.setValues(x, y, z);
    g.rotation.y = yaw;
    final bulb = three.MeshBasicMaterial.fromMap({'color': onColor});
    g.traverse((o) {
      if (o is three.Mesh && o.name == 'bulb') o.material = bulb;
    });
    // soft cone of light under the shade (see-through: taps pass through)
    three.Mesh? cone;
    if (coneHeight > 0) {
      cone = three.Mesh(
        three.CylinderGeometry(0.12, coneBottom, coneHeight, 18, 1, true),
        three.MeshBasicMaterial.fromMap({
          'color': 0xFFE6B0,
          'transparent': true,
          'opacity': 0.1,
          'depthWrite': false,
          'side': three.DoubleSide,
        }),
      );
      cone.name = 'glass';
      cone.position.setValues(0, coneY, 0);
      g.add(cone);
    }
    three.Mesh? floorPool;
    if (pool != null) {
      // pool of warm light on the floor below
      floorPool = three.Mesh(
        SceneKit.plane(2.8, 2.8),
        three.MeshBasicMaterial.fromMap({
          'map': pool,
          'color': 0xFFE2B0,
          'transparent': true,
          'opacity': 0.5,
          'depthWrite': false,
        }),
      );
      floorPool.name = 'glass';
      floorPool.rotation.x = -math.pi / 2;
      floorPool.position.setValues(x, 0.02, z);
      _root.add(floorPool);
    }
    _root.add(g);
    _out.lamps.add(
      LampObject(
        id,
        label,
        g,
        bulb,
        cone,
        floorPool,
        onColor: onColor,
        offColor: offColor,
      ),
    );
  }

  /// Code-built pendant used when the lamp GLB is missing.
  three.Object3D _lampBoxes({required bool copper}) {
    final g = three.Group();
    final cordLen = copper ? 1.3 : 0.9;
    g.add(
      SceneKit.mesh(
        SceneKit.cyl(0.008, 0.008, cordLen, 6),
        SceneKit.mat(AppColors.metalBlack),
        y: -cordLen / 2,
      ),
    );
    g.add(
      copper
          ? SceneKit.mesh(
              SceneKit.cyl(0.05, 0.22, 0.4, 18),
              SceneKit.mat(0xB87333, roughness: 0.3, metalness: 0.85),
              y: -1.5,
            )
          : SceneKit.mesh(
              SceneKit.cyl(0.1, 0.3, 0.26, 18),
              SceneKit.mat(
                AppColors.metalBlack,
                roughness: 0.5,
                metalness: 0.4,
              ),
              y: -0.98,
            ),
    );
    g.add(
      SceneKit.mesh(
        SceneKit.sphere(copper ? 0.07 : 0.09, 10),
        SceneKit.basic(0xFFD9A0),
        y: copper ? -1.68 : -1.06,
      )..name = 'bulb',
    );
    return g;
  }

  // ---- gate --------------------------------------------------------------
  /// Two hinged glass doors in a black metal frame that swing open.
  void _gate() {
    final glb = models?.models['gate'];
    if (glb != null) {
      final m = _addModel(glb);
      final left = m.getObjectByName('doorLeft');
      final right = m.getObjectByName('doorRight');
      if (left != null && right != null) {
        _gateGlb = true;
        for (final d in [left, right]) {
          d.name = 'gate'; // a tap on a door opens the gate
          _out.doors.add(d);
        }
        final open = textures.sign('open');
        final panel = m.getObjectByName('panelRight');
        if (open != null && panel != null) {
          panel.add(
            SceneKit.mesh(
              SceneKit.plane(0.8, 0.2),
              three.MeshBasicMaterial({three.MaterialProperty.map: open}),
              y: 2.0,
              z: 0.025,
            ),
          );
        }
      } else {
        _root.remove(m);
      }
    }
    _skipVisuals = _gateGlb;
    _gateBoxes();
    _skipVisuals = false;
  }

  void _gateBoxes() {
    final frame = SceneKit.mat(
      AppColors.doorFrame,
      roughness: 0.4,
      metalness: 0.4,
    );
    const z = SceneConfig.frontZ + 0.15;
    const half = SceneConfig.gateHalfWidth;
    for (final s in const [-1.0, 1.0]) {
      _add(SceneKit.box(0.3, 3.4, 0.55), frame, s * (half + 0.15), 1.7, z);
    }
    _add(SceneKit.box(half * 2 + 0.6, 0.35, 0.55), frame, 0, 3.55, z);
    // walnut fascia sign above the door
    _add(
      SceneKit.box(6.2, 1.5, 0.22),
      _walnut,
      0,
      5.3,
      SceneConfig.frontZ + 0.3,
    );
    final canteen = textures.sign('canteen');
    if (canteen != null) {
      final sign = _add(
        SceneKit.plane(6.0, 1.5),
        three.MeshBasicMaterial({three.MaterialProperty.map: canteen}),
        0,
        5.3,
        SceneConfig.frontZ + 0.42,
        always: true,
      );
      sign.name = 'sign';
    }
    final glass = SceneKit.glass(AppColors.glass, 0.3);
    final brass = SceneKit.mat(
      AppColors.brass,
      metalness: 0.8,
      roughness: 0.25,
    );
    for (final hinge in _gateGlb ? const <double>[] : const [-1.0, 1.0]) {
      final pivot = three.Group();
      pivot.name = 'gate';
      pivot.position.setValues(hinge * half, 0, SceneConfig.frontZ + 0.15);
      final panel = three.Group();
      panel.position.setValues(-hinge * 1.0, 0, 0);
      panel.add(SceneKit.mesh(SceneKit.box(1.9, 3.1, 0.03), glass, y: 1.7));
      panel.add(SceneKit.mesh(SceneKit.box(2.0, 0.12, 0.08), frame, y: 0.1));
      panel.add(SceneKit.mesh(SceneKit.box(2.0, 0.12, 0.08), frame, y: 3.3));
      for (final sx in const [-0.95, 0.95]) {
        panel.add(
          SceneKit.mesh(SceneKit.box(0.1, 3.3, 0.08), frame, x: sx, y: 1.65),
        );
      }
      final handleX = -hinge * 0.78;
      for (final hz in const [0.1, -0.1]) {
        panel.add(
          SceneKit.mesh(
            SceneKit.cyl(0.02, 0.02, 1.0, 10),
            brass,
            x: handleX,
            y: 1.2,
            z: hz,
          ),
        );
      }
      if (hinge > 0) {
        final open = textures.sign('open');
        if (open != null) {
          panel.add(
            SceneKit.mesh(
              SceneKit.plane(0.8, 0.2),
              three.MeshBasicMaterial({three.MaterialProperty.map: open}),
              y: 2.0,
              z: 0.025,
            ),
          );
        }
      }
      pivot.add(panel);
      _root.add(pivot);
      _out.doors.add(pivot);
    }
    final mat = _add(
      SceneKit.plane(3.6, 1.8),
      SceneKit.mat(AppColors.skirting, roughness: 1),
      0,
      0.02,
      SceneConfig.frontZ + 1.5,
      name: 'ground',
      always: true,
    );
    mat.rotation.x = -1.5708;
    final inner = _add(
      SceneKit.plane(3.6, 1.4),
      SceneKit.mat(AppColors.skirting, roughness: 1),
      0,
      0.02,
      SceneConfig.frontZ - 1.0,
      name: 'floor',
      always: true,
    );
    inner.rotation.x = -1.5708;
  }

  // ---- fridges: open glass-door display coolers ----------------------------
  void _fridges() {
    // Back-wall corners keep their bays; the three bays that made way for the
    // service counter moved onto the side walls near the entrance corners.
    _fridgeBay(x: -7.6, z: SceneConfig.backZ, yaw: 0, width: 3.6);
    _fridgeBay(x: 7.6, z: SceneConfig.backZ, yaw: 0, width: 3.6);
    const wall = SceneConfig.halfWidth - 0.06;
    _fridgeBay(x: -wall, z: 0.65, yaw: math.pi / 2, width: 2.9);
    _fridgeBay(x: -wall, z: 3.65, yaw: math.pi / 2, width: 2.9);
    _fridgeBay(x: wall, z: 0.65, yaw: -math.pi / 2, width: 2.9);
    _out.colliders.add(
      const Collider(-9.5, 9.5, SceneConfig.backZ, SceneConfig.backZ + 1.1),
    );
  }

  /// One open glass-door cooler. Built facing +z at the origin, then the whole
  /// group is rotated and moved into place ([yaw] pi/2 faces +x, -pi/2 faces -x).
  void _fridgeBay({
    required double x,
    required double z,
    required double yaw,
    required double width,
  }) {
    final glb = models?.models[width > 3.2 ? 'fridge_bay_36' : 'fridge_bay_29'];
    if (glb != null) {
      final m = _addModel(glb);
      m.position.setValues(x, 0, z);
      m.rotation.y = yaw;
      _fridgeCollider(x, z, yaw, width);
      return;
    }
    final body = SceneKit.mat(AppColors.fridgeBody, roughness: 0.5);
    final glass = SceneKit.glass(AppColors.glass, 0.16);
    final brass = SceneKit.mat(
      AppColors.brass,
      metalness: 0.8,
      roughness: 0.25,
    );
    final led = SceneKit.basic(AppColors.lampWarm);
    const shelfYs = [0.45, 1.05, 1.65, 2.25];
    final colors = <int>[
      for (final c in catalog.categories) c.color,
      0xFFFFFF,
      0xE8E0D2,
    ];
    final g = three.Group();
    void add(
      three.BufferGeometry geo,
      three.Material mat,
      double px,
      double py,
      double pz,
    ) => g.add(SceneKit.mesh(geo, mat, x: px, y: py, z: pz));

    add(SceneKit.box(width, 2.9, 0.05), body, 0, 1.45, 0.03); // back
    for (final s in const [-1.0, 1.0]) {
      add(
        SceneKit.box(0.06, 2.9, 0.95),
        body,
        s * (width / 2 - 0.03),
        1.45,
        0.5,
      ); // sides
    }
    add(SceneKit.box(width, 0.3, 0.95), body, 0, 0.15, 0.5); // plinth
    add(SceneKit.box(width, 0.25, 0.95), _oak, 0, 2.85, 0.5); // oak top
    add(SceneKit.box(width - 0.2, 0.05, 0.05), led, 0, 2.68, 0.95); // LED strip
    final goods = <List<double>>[];
    for (final y in shelfYs) {
      add(SceneKit.box(width - 0.12, 0.03, 0.9), _oak, 0, y, 0.5);
      var gx = -width / 2 + 0.25;
      var i = 0;
      while (gx < width / 2 - 0.25) {
        final h = 0.26 + ((i * 7 + y * 13).floor() % 3) * 0.05;
        goods.add([
          gx,
          y + 0.015 + h / 2,
          0.78,
          h,
          colors[(i + (y * 10).floor()) % colors.length].toDouble(),
        ]);
        gx += 0.17;
        i++;
      }
    }
    add(
      SceneKit.box(width - 0.1, 2.5, 0.03),
      glass,
      0,
      1.5,
      1.0,
    ); // glass front
    for (final s in const [-0.55, 0.55]) {
      add(
        SceneKit.box(0.04, 1.0, 0.06),
        brass,
        s * (width / 3.6),
        1.5,
        1.05,
      ); // handles
    }
    final inst = three.InstancedMesh(
      SceneKit.box(0.13, 1.0, 0.2),
      SceneKit.mat(0xFFFFFF, roughness: 0.5),
      goods.length,
    );
    inst.frustumCulled = false;
    final m = three.Matrix4();
    for (var i = 0; i < goods.length; i++) {
      final gd = goods[i];
      m.makeScale(1, gd[3], 1);
      m.setPosition(gd[0], gd[1], gd[2]);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, three.Color.fromHex32(gd[4].toInt()));
    }
    inst.instanceMatrix!.needsUpdate = true;
    inst.instanceColor!.needsUpdate = true;
    g.add(inst);
    g.position.setValues(x, 0, z);
    g.rotation.y = yaw;
    _root.add(g);
    _fridgeCollider(x, z, yaw, width);
  }

  void _fridgeCollider(double x, double z, double yaw, double width) {
    if (yaw != 0) {
      // side-wall bay: footprint is 1.1 deep in x and [width] long in z
      final dir = yaw > 0 ? 1.0 : -1.0;
      final x2 = x + dir * 1.1;
      _out.colliders.add(
        Collider(
          x < x2 ? x : x2,
          x < x2 ? x2 : x,
          z - width / 2,
          z + width / 2,
        ),
      );
    }
  }

  // ---- service counter island (straight ahead of the door) -----------------
  /// Cream ribbed base, two glass display cabinets (bakery left, snacks right),
  /// a kitchen pass window, frosted side windows, four menu screens and
  /// copper pendant lamps. The cabinet goods are real, buyable products.
  void _serviceCounter() {
    final glb = models?.models['service_counter'];
    if (glb != null) _addModel(glb);
    _skipVisuals = glb != null;
    _serviceCounterBoxes();
    _skipVisuals = false;
  }

  void _serviceCounterBoxes() {
    const zBack = SceneConfig.backZ;
    const cz = SceneConfig.counterZ; // centre of the front bar
    const depth = 1.5;
    const front = cz + depth / 2; // z of the glass front
    const baseH = 0.85;
    const cabW = 4.6;
    const midW = 1.2;
    const cabCx = midW / 2 + cabW / 2;
    const half = midW / 2 + cabW;
    final cream = SceneKit.mat(0xEFE2C8, roughness: 0.8);
    final creamDark = SceneKit.mat(0xDCC9A6, roughness: 0.8);
    final black = SceneKit.mat(0x14161A, roughness: 0.35, metalness: 0.4);
    final steel = SceneKit.mat(0xC9CDD2, roughness: 0.3, metalness: 0.8);
    final glass = SceneKit.glass(AppColors.glass, 0.12);

    // ribbed base: slats over a solid core, centre block taller
    for (final side in const [-1.0, 1.0]) {
      _add(
        SceneKit.box(cabW, baseH - 0.05, depth - 0.06),
        creamDark,
        side * cabCx,
        (baseH - 0.05) / 2,
        cz,
      );
      final slats = (cabW / 0.158).round();
      for (var i = 0; i < slats; i++) {
        final x =
            side * cabCx - cabW / 2 + 0.075 + i * (cabW - 0.15) / (slats - 1);
        _add(
          SceneKit.box(0.06, baseH - 0.05, 0.05),
          cream,
          x,
          (baseH - 0.05) / 2,
          front + 0.02,
        );
      }
    }
    _add(SceneKit.box(midW, 1.25, depth), creamDark, 0, 0.625, cz);
    for (var i = 0; i < 12; i++) {
      final x = -midW / 2 + 0.06 + i * (midW - 0.12) / 11;
      _add(SceneKit.box(0.06, 1.2, 0.05), cream, x, 0.62, front + 0.03);
    }
    _add(SceneKit.box(midW + 0.1, 0.05, depth + 0.1), cream, 0, 1.275, cz);

    // glass cabinets
    const shelfYs = [0.98, 1.3, 1.62];
    final specs = <({double side, List<String> ids})>[
      (side: -1.0, ids: <String>[]),
      (side: 1.0, ids: <String>[]),
    ];
    for (final c in specs) {
      final cx = c.side * cabCx;
      const top = baseH + 1.12;
      _add(SceneKit.box(cabW, 0.05, depth), black, cx, baseH + 0.025, cz);
      _add(SceneKit.box(cabW, 0.05, depth + 0.06), black, cx, top + 0.025, cz);
      for (final sx in const [-1.0, 1.0]) {
        _add(
          SceneKit.box(0.05, 1.12, 0.05),
          black,
          cx + sx * (cabW / 2 - 0.025),
          baseH + 0.56,
          front - 0.03,
        );
        _add(
          SceneKit.box(0.03, 1.12, depth - 0.1),
          glass,
          cx + sx * (cabW / 2 - 0.02),
          baseH + 0.56,
          cz,
          name: 'glass',
        );
      }
      _add(
        SceneKit.box(cabW - 0.1, 0.9, 0.04),
        SceneKit.mat(0xE9E4DA, roughness: 0.6),
        cx,
        baseH + 0.6,
        cz - 0.6,
      );
      for (final y in shelfYs) {
        _add(
          SceneKit.box(cabW - 0.1, 0.025, depth - 0.2),
          steel,
          cx,
          y,
          cz - 0.02,
        );
      }
      _add(
        SceneKit.box(cabW - 0.1, 1.07, 0.025),
        glass,
        cx,
        baseH + 0.575,
        front - 0.03,
        name: 'glass',
      );

      final items = <Product>[
        for (final id in c.ids)
          for (final p in catalog.products)
            if (p.id == id) p,
      ];
      if (items.isEmpty) continue;
      for (var l = 0; l < shelfYs.length; l++) {
        final y0 = shelfYs[l] + 0.0125;
        // the left cabinet keeps the left end of two shelves free for the
        // showcase pieces (cake plate on top, muffin below it)
        const lead = 0.22;
        var x = cx - cabW / 2 + lead;
        final xEnd = cx + cabW / 2 - 0.22;
        var k = l;
        var item = items[k % items.length];
        var run = 0;
        var runStart = true;
        while (true) {
          final spec = PackageSpec.of(item);
          if (x + spec.width > xEnd) break;
          _places.add(
            _Place(
              item,
              x + spec.width / 2,
              y0 + spec.height / 2,
              front - 0.2 - spec.depth / 2,
              0,
              faceZ: true,
            ),
          );
          if (runStart) {
            (_tagsZ[item.id] ??= []).add([
              x + 0.11,
              shelfYs[l] -
                  0.05, // hangs below the shelf edge, clear of the product
              front - 0.06,
            ]);
            runStart = false;
          }
          x += spec.width + 0.03;
          run++;
          if (run >= 3) {
            run = 0;
            k++;
            item = items[k % items.length];
            runStart = true;
            x += 0.06;
          }
        }
      }
    }
    // showcase pieces on the left cabinet: each is a whole GLB model that stands
    // for a product (tap it to see it spin, then buy it), with a price tag
    void tag(String productId, double x, double shelfY) {
      (_tagsZ[productId] ??= []).add([x, shelfY - 0.05, front - 0.06]);
    }

    const gapMin = 0.1; // clear space between neighbours (back row and tags show)
    final allUnits = <String, DisplayStock>{};
    for (final entry in showcaseSections.entries) {
      final sec = entry.value;
      final pieces = <ShowcasePiece>[
        for (final p in allShowcasePieces)
          if (p.zone == entry.key && models != null) p,
      ];
      if (pieces.isEmpty) continue;
      final shelfY = shelfYs[sec.shelf];
      final cabLeft = sec.side * cabCx - cabW / 2;
      double natural(ShowcasePiece p) =>
          (allShowcaseDims[p.model]?.$1 ?? 0.3) * p.scale;
      // the section sign takes the left end of the shelf, the food the rest
      // of the full counter width
      // (the sign goes on the glass front, so the food uses the full width)
      final areaL = cabLeft + 0.1;
      final areaR = cabLeft + cabW - 0.1;
      final cap = areaR - areaL;
      // One row across the whole counter. Only when that row is full (the
      // pieces would have to shrink a lot) the rest go on a back row.
      final all = pieces.fold<double>(0, (a, p) => a + natural(p));
      final fit1 = (cap - 0.1 - gapMin * (pieces.length - 1)) / all;
      final rows = <List<ShowcasePiece>>[[]];
      if (fit1 >= 0.42) {
        rows[0].addAll(pieces);
      } else {
        rows.add([]);
        var used = 0.0;
        for (final p in pieces) {
          final w = natural(p) * 0.95 + gapMin;
          if (used + w > cap - 0.1 && rows[0].isNotEmpty) {
            rows[1].add(p);
          } else {
            rows[0].add(p);
            used += w;
          }
        }
      }
      // one scale for the whole shelf: big enough to fill it, small enough that
      // every row keeps its gaps (never above 1.25 or below 0.5)
      var fit = 1.25;
      for (final row in rows) {
        final sum = row.fold<double>(0, (a, p) => a + natural(p));
        fit = math.min(
          fit,
          (cap - 0.1 - gapMin * (row.length - 1)) / sum,
        );
      }
      fit = fit.clamp(0.4, 1.25);
      for (var r = 0; r < rows.length; r++) {
        final row = rows[r];
        if (row.isEmpty) continue;
        final back = r > 0;
        final sum = row.fold<double>(0, (a, p) => a + natural(p) * fit);
        final from = areaL + 0.05;
        final to = areaR - 0.05;
        // spread the row over the whole width (gap capped, the rest is margin)
        final gap = row.length > 1
            ? math.min(0.6, (to - from - sum) / (row.length - 1))
            : 0.0;
        final total = sum + gap * (row.length - 1);
        final x0 = from + (to - from - total) / 2;
        // The food is tipped back towards the shopper: a shelf near eye
        // height is seen edge-on, so a flat plate hides what is on it. A solid
        // wedge (low at the glass, high at the back) carries each row, sitting
        // right on the shelf board with no gap under it. The higher the shelf,
        // the steeper the slope.
        final tilt = const [0.2, 0.28, 0.4][sec.shelf.clamp(0, 2)];
        const boardD = 0.42;
        final rise = boardD * math.tan(tilt);
        final zc = front - (back ? 0.80 : 0.37);
        final base = shelfY + 0.0125 + (back ? 0.05 : 0);
        // one slanted tray under the whole row, like the shelves of a bakery case
        final trayW = areaR - areaL;
        final trayX = (areaL + areaR) / 2;
        _add(_wedge(trayW, boardD, rise), steel, trayX, base, zc);
        if (back) {
          // block under the back wedge so it stands higher than the front row
          _add(
            SceneKit.box(trayW, 0.05, boardD),
            steel,
            trayX,
            shelfY + 0.0125 + 0.025,
            zc,
          );
        }
        // surface height at the middle of the wedge
        final yTop = base + 0.012 + rise / 2;
        var x = x0;
        for (final p in row) {
          final w = natural(p) * fit;
          final cx2 = x + w / 2;
          final sc = p.scale * fit;
          // the base sits a hair above the shelf board (no z-fighting)
          // an empty holder now; the model itself is loaded when the shopper
          // comes near (see StoreScene._updateLazyLoading)
          final o = three.Group()
            ..scale.setValues(sc, sc, sc)
            ..rotation.x = tilt
            ..position.setValues(cx2, yTop, zc);
          _root.add(o);
          _register('showcase', 'showcase_${p.model}', o, template: p.model);
          final stock = allUnits[p.productId] ??= DisplayStock();
          _out.lazy.add(
            LazyShowcase(p.model, o, (src) {
              final m = _cloneModel(src);
              o.add(m);
              stock.addModel(m);
            }),
          );
          if (back) {
            tag(p.productId, cx2, shelfY); // on the front lip
          } else {
            // a card standing on the tray right in front of its product
            (_tagsZ[p.productId] ??= []).add([
              cx2,
              base + 0.012 + 0.034 + 0.02 * math.tan(tilt),
              zc + boardD / 2 - 0.03,
            ]);
          }
          x += w + gap;
        }
      }
    }
    _out.displays.addAll(allUnits);
    // the front bar; the side wings have their own colliders (see _counterWings)
    _out.colliders.add(
      Collider(-half - 0.1, half + 0.1, cz - depth / 2, front + 0.45),
    );

    // kitchen pass window on the wall above the island
    const wz = zBack + 0.07;
    _add(
      SceneKit.box(7.4, 1.3, 0.04),
      SceneKit.mat(0xE4E0D8),
      0,
      2.3,
      zBack + 0.03,
    );
    for (final y in const [1.62, 2.98]) {
      _add(SceneKit.box(7.6, 0.1, 0.1), black, 0, y, wz);
    }
    for (final x in const [-3.75, 3.75]) {
      _add(SceneKit.box(0.1, 1.46, 0.1), black, x, 2.3, wz);
    }
    _add(SceneKit.box(7.2, 0.05, 0.5), steel, 0, 1.7, zBack + 0.3);
    final chefModel = models?.models['chef'];
    for (final x in const [-1.2, 0.9]) {
      final shirtColor = x < 0 ? 0x5A1E2B : 0xF2F2F0;
      if (chefModel != null) {
        _addModel(
          chefModel,
          shirt: shirtColor,
        ).position.setValues(x, 2.1, zBack + 0.5);
        continue;
      }
      final shirt = SceneKit.mat(shirtColor);
      _add(SceneKit.box(0.5, 0.65, 0.3), shirt, x, 2.1, zBack + 0.5);
      _add(
        SceneKit.sphere(0.13),
        SceneKit.mat(AppColors.skin),
        x,
        2.57,
        zBack + 0.5,
      );
      _add(
        SceneKit.cyl(0.14, 0.15, 0.14, 12),
        SceneKit.mat(0xF4F4F2),
        x,
        2.74,
        zBack + 0.5,
      );
    }
    _add(
      SceneKit.box(0.45, 0.25, 0.3),
      SceneKit.mat(0x2A2D31, metalness: 0.4),
      2.4,
      1.85,
      zBack + 0.35,
    );

    // four menu screens on the slat panel
    const labels = ['menu_video', 'menu_a', 'menu_b', 'menu_cake'];
    for (var i = 0; i < 4; i++) {
      final x = -2.445 + i * 1.63;
      _add(SceneKit.box(1.58, 0.92, 0.05), black, x, 3.78, zBack + 0.1);
      final tex = textures.sign(labels[i]);
      _add(
        SceneKit.plane(1.5, 0.84),
        tex != null
            ? three.MeshBasicMaterial({three.MaterialProperty.map: tex})
            : SceneKit.basic(0x2A2D31),
        x,
        3.78,
        zBack + 0.14,
        always: true,
      );
    }
  }

  // ---- counter wings: the side arms of the C-shaped counter ---------------
  /// A glass display at each end of the front bar, running back to the wall and
  /// facing outwards, stocked with real, buyable products: fruit and dairy on
  /// the left, drinks and snacks on the right.
  void _counterWings() {
    const midW = 1.2, cabW = 4.6, half = midW / 2 + cabW; // 5.2
    const zBack = SceneConfig.backZ;
    const wingBack = SceneConfig.counterZ - 0.75; // back edge of the front bar
    const wingCz = (zBack + wingBack) / 2;
    const levels = [
      0.875,
      1.4,
    ]; // glass floor and the shelf: 52 cm of room for bottles
    final model = models?.models['counter_wing'];
    final sets = <({double side, String id, List<String> ids})>[
      (
        side: -1.0,
        id: 'counter_wing_left',
        ids: [
          'apple',
          'banana',
          'orange',
          'plum',
          'milk',
          'yogurt',
          'cheese',
          'icecream',
        ],
      ),
      (
        side: 1.0,
        id: 'counter_wing_right',
        ids: [
          'cola',
          'oj',
          'water',
          'coffee',
          'chips',
          'choco',
          'cookies',
          'nachos',
        ],
      ),
    ];
    for (final c in sets) {
      final s = c.side;
      if (model != null) {
        final o = _addModel(model)
          ..position.setValues(s * (half - 0.75), 0, wingCz)
          ..rotation.y = s > 0 ? math.pi / 2 : -math.pi / 2;
        _register('counter', c.id, o);
      } else {
        _wingBoxes(s * (half - 0.75), wingCz, wingBack - zBack, levels);
      }
      final items = <Product>[
        for (final id in c.ids)
          for (final p in catalog.products)
            if (p.id == id) p,
      ];
      if (items.isNotEmpty) {
        // Lanes along the wing, each product several rows deep on a slanted
        // tray (low at the glass, higher at the back) so every row shows and
        // the shelf is full. One price tag per run of lanes, standing at the
        // front of the tray.
        const tilt = 0.1, trayD = 1.2;
        const zStart = zBack + 0.22, zEnd = wingBack - 0.12;
        final rise = trayD * math.tan(tilt);
        final front0 = half - 0.1; // outer face the shopper looks at
        for (var l = 0; l < levels.length; l++) {
          final yBase = levels[l] + 0.0125;
          // plan the lanes first, then spread the leftover width over them
          final lanes = <({Product item, PackageSpec spec})>[];
          final runStarts = <int>[];
          var k = l * 3, run = 0, used = 0.0;
          var item = items[k % items.length];
          while (true) {
            final spec = PackageSpec.of(item);
            if (used + spec.width > zEnd - zStart) break;
            if (run == 0) runStarts.add(lanes.length);
            lanes.add((item: item, spec: spec));
            used += spec.width + 0.03;
            if (++run >= 3) {
              run = 0;
              k++;
              item = items[k % items.length];
              used += 0.04;
            }
          }
          if (lanes.isEmpty) continue;
          final spare = zEnd - zStart - used;
          final extra = math.min(0.08, spare / lanes.length);
          final off = (spare - extra * lanes.length) / 2;
          // the tray under all of it
          final trayLen = zEnd - zStart;
          _add(
            _wedge(trayLen, trayD, rise),
            SceneKit.mat(0x2A2D31, roughness: 0.5),
            s * (front0 - trayD / 2),
            yBase,
            (zStart + zEnd) / 2,
          ).rotation.y = s > 0 ? math.pi / 2 : -math.pi / 2;
          var z = zStart + off;
          final centers = <double>[];
          for (var i = 0; i < lanes.length; i++) {
            final spec = lanes[i].spec;
            final zc = z + spec.width / 2;
            centers.add(zc);
            // rows deep: d is the distance back from the glass
            var d = 0.06;
            final pitch = spec.depth + 0.04;
            while (d + spec.depth <= trayD) {
              final dc = d + spec.depth / 2; // row centre
              final surf = 0.012 + dc * math.tan(tilt);
              final h = spec.height / 2;
              // centre of the package: on the slanted surface, along its normal
              final px = s * (front0 - dc + h * math.sin(tilt));
              final py = yBase + surf + h * math.cos(tilt);
              _places.add(
                _Place(
                  lanes[i].item,
                  px,
                  py,
                  zc,
                  s.toInt(),
                  tilt: tilt,
                ),
              );
              d += pitch;
            }
            z += spec.width + 0.03 + extra;
            if (runStarts.contains(i + 1)) z += 0.04;
          }
          for (final rs in runStarts) {
            // centre the tag on its run of up to three lanes
            final end = math.min(rs + 3, lanes.length);
            final mid = (centers[rs] + centers[end - 1]) / 2;
            (_tags[lanes[rs].item.id] ??= []).add([
              s * (front0 + 0.02),
              yBase + 0.012 + 0.04,
              mid,
            ]);
          }
        }
      }
      _out.colliders.add(
        Collider(
          s > 0 ? half - 1.5 : -half - 0.45,
          s > 0 ? half + 0.45 : -half + 1.5,
          zBack,
          wingBack,
        ),
      );
    }
  }

  /// Code-built wing used when counter_wing.glb is missing.
  void _wingBoxes(double x, double cz, double length, List<double> levels) {
    _root.add(
      SceneKit.mesh(
        SceneKit.box(1.44, 0.8, length),
        SceneKit.mat(0xDCC9A6),
        x: x,
        y: 0.4,
        z: cz,
      ),
    );
    _root.add(
      SceneKit.mesh(
        SceneKit.box(1.4, 0.025, length - 0.1),
        SceneKit.mat(0xC9CDD2, roughness: 0.3, metalness: 0.8),
        x: x,
        y: levels.last,
        z: cz,
      ),
    );
    _root.add(
      SceneKit.mesh(
        SceneKit.box(1.5, 0.05, length),
        SceneKit.mat(0x14161A),
        x: x,
        y: 1.995,
        z: cz,
      ),
    );
  }

  // ---- wall display cases: tall glass cabinets with buyable products ------
  /// Two long cabinets on the back wall, left and right of the counter, in the
  /// style of the counter's glass display. Every product on them can be tapped
  /// and bought (the products are real spots, like the counter's).
  void _wallDisplays() {
    const zBack = SceneConfig.backZ;
    const front = zBack + 0.95, width = 5.5;
    const shelfYs = [
      0.6,
      1.14,
      1.68,
      2.22,
    ]; // 54 cm between shelves: bottles fit
    final sets = <({double x, List<String> ids})>[
      (
        x: -7.0,
        ids: [
          'apple',
          'banana',
          'orange',
          'plum',
          'milk',
          'yogurt',
          'cheese',
          'icecream',
        ],
      ),
      (
        x: 7.0,
        ids: [
          'cola',
          'oj',
          'water',
          'coffee',
          'chips',
          'choco',
          'cookies',
          'nachos',
        ],
      ),
    ];
    final model = models?.models['wall_display'];
    for (final c in sets) {
      if (model != null) {
        _addModel(model).position.setValues(c.x, 0, zBack);
      } else {
        _wallDisplayBoxes(c.x, shelfYs, width);
      }
      final items = <Product>[
        for (final id in c.ids)
          for (final p in catalog.products)
            if (p.id == id) p,
      ];
      if (items.isNotEmpty) {
        for (var l = 0; l < shelfYs.length; l++) {
          final y0 = shelfYs[l] + 0.0125;
          var x = c.x - width / 2 + 0.2;
          final xEnd = c.x + width / 2 - 0.2;
          var k = l;
          var item = items[k % items.length];
          var run = 0;
          var runStart = true;
          while (true) {
            final spec = PackageSpec.of(item);
            if (x + spec.width > xEnd) break;
            _places.add(
              _Place(
                item,
                x + spec.width / 2,
                y0 + spec.height / 2,
                front - 0.2 - spec.depth / 2,
                0,
                faceZ: true,
              ),
            );
            if (runStart) {
              // price tag hangs below the shelf edge, clear of the products
              (_tagsZ[item.id] ??= []).add([
                x + 0.11,
                shelfYs[l] - 0.05,
                front - 0.06,
              ]);
              runStart = false;
            }
            x += spec.width + 0.03;
            run++;
            if (run >= 3) {
              run = 0;
              k++;
              item = items[k % items.length];
              runStart = true;
              x += 0.06;
            }
          }
        }
      }
      _out.colliders.add(
        Collider(c.x - width / 2, c.x + width / 2, zBack, front + 0.05),
      );
    }
  }

  /// Code-built case used when wall_display.glb is missing.
  void _wallDisplayBoxes(double cx, List<double> shelfYs, double width) {
    const zBack = SceneConfig.backZ;
    final black = SceneKit.mat(0x14161A, roughness: 0.35, metalness: 0.4);
    final steel = SceneKit.mat(0xC9CDD2, roughness: 0.3, metalness: 0.8);
    _root.add(
      SceneKit.mesh(
        SceneKit.box(width, 0.4, 0.9),
        SceneKit.mat(0xDCC9A6),
        x: cx,
        y: 0.2,
        z: zBack + 0.5,
      ),
    );
    _root.add(
      SceneKit.mesh(
        SceneKit.box(width - 0.1, 2.1, 0.04),
        SceneKit.mat(0xE9E4DA),
        x: cx,
        y: 1.45,
        z: zBack + 0.03,
      ),
    );
    for (final y in shelfYs) {
      _root.add(
        SceneKit.mesh(
          SceneKit.box(width - 0.1, 0.025, 0.86),
          steel,
          x: cx,
          y: y,
          z: zBack + 0.46,
        ),
      );
    }
    _root.add(
      SceneKit.mesh(
        SceneKit.box(width, 0.06, 0.96),
        black,
        x: cx,
        y: 2.53,
        z: zBack + 0.48,
      ),
    );
    final glass = SceneKit.mesh(
      SceneKit.box(width - 0.1, 2.05, 0.02),
      SceneKit.glass(AppColors.glass, 0.12),
      x: cx,
      y: 1.45,
      z: zBack + 0.945,
    )..name = 'glass';
    _root.add(glass);
  }

  // ---- checkout counter ---------------------------------------------------
  void _counter() {
    final glb = models?.models['checkout_counter'];
    if (glb != null) _addModel(glb);
    _skipVisuals = glb != null;
    _counterBoxes();
    _skipVisuals = false;
  }

  void _counterBoxes() {
    _add(SceneKit.box(3.0, 1.0, 1.0), _walnut, 7.0, 0.5, 3.6);
    _add(SceneKit.box(3.2, 0.06, 1.2), _oak, 7.0, 1.03, 3.6);
    _add(
      SceneKit.box(1.4, 0.04, 0.5),
      SceneKit.mat(0x1E2125),
      6.5,
      1.08,
      3.6,
    ); // belt
    _add(
      SceneKit.box(0.35, 0.28, 0.04),
      SceneKit.mat(0x111315),
      7.8,
      1.3,
      3.4,
    ); // POS screen
    _add(
      SceneKit.box(0.06, 0.2, 0.06),
      SceneKit.mat(AppColors.doorSilver),
      7.8,
      1.17,
      3.4,
    );
    _out.colliders.add(const Collider(5.4, 8.6, 2.9, 4.3));
  }

  // ---- plants: pots with real leaves ---------------------------------------
  void _plants() {
    final plantModel = models?.models['plant'];
    _skipVisuals = plantModel != null;
    _plantsBoxes(plantModel);
    _skipVisuals = false;
  }

  void _plantsBoxes(three.Object3D? plantModel) {
    const spots = [
      [9.0, 4.8, 1.0],
      [-2.9, 4.9, 0.8],
      [2.9, 4.9, 0.8],
    ];
    final leaves = <three.Matrix4>[];
    final colors = <int>[];
    const greens = [0x2F6B34, 0x3E8A43, 0x4F9E4B, 0x2A5E32];
    final potA = SceneKit.mat(AppColors.charcoal, roughness: 0.4);
    final potB = SceneKit.mat(AppColors.terracotta, roughness: 0.7);
    final soil = SceneKit.mat(0x3A2A1E, roughness: 1);
    var seed = 0;
    var n = 0;
    for (final s in spots) {
      final x = s[0], z = s[1], k = s[2];
      final pot = (n++ % 2 == 0) ? potA : potB;
      if (plantModel != null) {
        final m = _addModel(plantModel, pot: pot);
        m.position.setValues(x, 0, z);
        m.scale.setValues(k, k, k);
        final besideGate = (x.abs() - 2.9).abs() < 0.01;
        _register(
          'plant',
          besideGate
              ? (x < 0 ? 'plant_gate_left' : 'plant_gate_right')
              : 'plant_$n',
          m,
        );
      }
      _add(SceneKit.cyl(0.26 * k, 0.19 * k, 0.5 * k, 16), pot, x, 0.25 * k, z);
      _add(SceneKit.cyl(0.25 * k, 0.25 * k, 0.02, 16), soil, x, 0.5 * k, z);
      _add(SceneKit.torus(0.25 * k, 0.018 * k), pot, x, 0.5 * k, z).rotation.x =
          math.pi / 2;
      for (var i = 0; i < 16; i++) {
        seed++;
        final r = (math.sin(seed * 12.9898) * 43758.5453).abs() % 1;
        final yaw = i * 2.39996;
        final tilt = 0.18 + (i % 4) * 0.16 + r * 0.1;
        final len = (0.55 + r * 0.45 + (i % 3) * 0.12) * k;
        final m = three.Matrix4().makeTranslation(x, 0.5 * k, z);
        m.multiply(three.Matrix4().makeRotationY(yaw));
        m.multiply(three.Matrix4().makeRotationX(tilt));
        m.multiply(three.Matrix4().makeTranslation(0, len / 2, 0));
        m.multiply(three.Matrix4().makeScale(0.075 * k, len / 2, 0.02));
        leaves.add(m);
        colors.add(greens[i % greens.length]);
      }
      _out.colliders.add(
        Collider(x - 0.3 * k, x + 0.3 * k, z - 0.3 * k, z + 0.3 * k),
      );
    }
    final mesh = three.InstancedMesh(
      SceneKit.sphere(1, 10),
      SceneKit.mat(0xFFFFFF, roughness: 0.6),
      leaves.length,
    );
    mesh.frustumCulled = false;
    for (var i = 0; i < leaves.length; i++) {
      mesh.setMatrixAt(i, leaves[i]);
      mesh.setColorAt(i, three.Color.fromHex32(colors[i]));
    }
    mesh.instanceMatrix!.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    if (plantModel == null) _root.add(mesh);
  }

  // ---- shelves ------------------------------------------------------------
  void _shelves() {
    final cats = catalog.categories;
    const wx = SceneConfig.wallShelfX;
    const ix = SceneConfig.innerShelfX;
    final units = <({double x, List<int> sides})>[
      (x: -wx, sides: [1]),
      (x: -ix, sides: [-1, 1]),
      (x: ix, sides: [-1, 1]),
      (x: wx, sides: [-1]),
    ];
    var catIndex = 0;
    for (final u in units) {
      final faces = <ShelfFace>[];
      for (final s in u.sides) {
        final cat = cats[catIndex % cats.length];
        catIndex++;
        faces.add(ShelfFace(cat, u.x + s * SceneConfig.shelfDepth / 2, s, u.x));
      }
      _unit(u.x, faces);
      _out.faces.addAll(faces);
      final minX = u.x - (u.sides.contains(-1) ? SceneConfig.shelfDepth : 0.08);
      final maxX = u.x + (u.sides.contains(1) ? SceneConfig.shelfDepth : 0.08);
      _out.colliders.add(
        Collider(
          minX,
          maxX,
          SceneConfig.shelfZStart - 0.1,
          SceneConfig.shelfZEnd + 0.1,
        ),
      );
      for (final f in faces) {
        _fillFace(f);
      }
    }
  }

  /// A wooden gondola: oak boards, walnut back and base, black metal posts,
  /// a dark rail for the white price tags and a walnut header with the name.
  void _unit(double x0, List<ShelfFace> faces) {
    const len = SceneConfig.shelfZEnd - SceneConfig.shelfZStart;
    const cz = (SceneConfig.shelfZEnd + SceneConfig.shelfZStart) / 2;
    const h = SceneConfig.shelfHeight;
    const d = SceneConfig.shelfDepth;
    final metal = SceneKit.mat(
      AppColors.metalBlack,
      roughness: 0.4,
      metalness: 0.5,
    );
    final unitMinX = x0 - (faces.any((f) => f.side < 0) ? d : 0.06);
    final unitMaxX = x0 + (faces.any((f) => f.side > 0) ? d : 0.06);
    final unitW = unitMaxX - unitMinX;
    final unitCx = (unitMinX + unitMaxX) / 2;
    final glb = shelfModel != null;
    if (!glb) {
      _add(SceneKit.box(0.08, h, len), _walnut, x0, h / 2, cz);
      for (final z in const [
        SceneConfig.shelfZStart,
        (SceneConfig.shelfZStart + SceneConfig.shelfZEnd) / 2,
        SceneConfig.shelfZEnd,
      ]) {
        _add(SceneKit.box(0.1, h, 0.07), metal, x0, h / 2, z);
      }
      _add(
        SceneKit.box(unitW + 0.04, 0.22, len + 0.04),
        _walnut,
        unitCx,
        0.11,
        cz,
      );
      _add(SceneKit.box(unitW + 0.04, 0.08, len + 0.08), _oak, unitCx, h, cz);
    }
    for (final f in faces) {
      final color = SceneKit.mat(f.category.color);
      final fx = x0 + f.side * d / 2;
      if (glb) _addGlbFace(x0, f, cz, color);
      if (!glb) {
        for (final level in SceneConfig.boardHeights) {
          _add(SceneKit.box(d, 0.04, len), _oak, fx, level, cz);
          _add(
            SceneKit.box(0.03, 0.04, len),
            _oak,
            x0 + f.side * (d - 0.015),
            level + 0.025,
            cz,
          );
          _add(
            SceneKit.box(0.02, 0.1, len - 0.06),
            metal,
            x0 + f.side * (d + 0.005),
            level - 0.05,
            cz,
          );
        }
        // oak end caps with a category-colour band so the aisle is recognisable from afar
        for (final z in const [
          SceneConfig.shelfZStart,
          SceneConfig.shelfZEnd,
        ]) {
          _add(SceneKit.box(d, h, 0.08), _oak, fx, h / 2, z);
          _add(SceneKit.box(d + 0.01, 0.35, 0.09), color, fx, h - 0.35, z);
        }
      }
      // walnut header board with a category-colour stripe and the name
      final hx = x0 + f.side * 0.1;
      if (!glb) {
        _add(SceneKit.box(0.1, 0.95, 4.1), _walnut, hx, h + 0.55, cz);
        _add(SceneKit.box(0.11, 0.1, 4.1), color, hx, h + 0.12, cz);
      }
      final tex = textures.sign(f.category.id);
      if (tex != null) {
        final plane = _add(
          SceneKit.plane(3.7, 0.925),
          three.MeshBasicMaterial({three.MaterialProperty.map: tex}),
          hx + f.side * 0.06,
          h + 0.6,
          cz,
        );
        plane.rotation.y = f.side > 0 ? 1.5708 : -1.5708;
      }
    }
  }

  /// Places one clone of the GLB shelf face and swaps its placeholder materials
  /// for the store textures and this aisle's colour (by material name).
  void _addGlbFace(double x0, ShelfFace f, double cz, three.Material band) {
    final m = shelfModel!.clone(true);
    m.position.setValues(x0, 0, cz);
    m.rotation.y = f.side > 0 ? 0 : math.pi;
    final metal = SceneKit.mat(
      AppColors.metalBlack,
      roughness: 0.4,
      metalness: 0.5,
    );
    m.traverse((o) {
      if (o is three.Mesh) {
        switch (o.material?.name) {
          case 'oak':
            o.material = _oak;
          case 'walnut':
            o.material = _walnut;
          case 'metal':
            o.material = metal;
          case 'band':
            o.material = band;
        }
      }
    });
    _root.add(m);
  }

  // ---- products: packed rows like a real shelf ----------------------------

  /// Fills every board of [f] edge to edge with runs of the same product,
  /// front-facing, like a supermarket gondola, with a price tag per run.
  void _fillFace(ShelfFace f) {
    final items = catalog
        .productsIn(f.category)
        .where((p) => p.displayModel == null)
        .toList();
    if (items.isEmpty) return;
    const d = SceneConfig.shelfDepth;
    const zEnd = SceneConfig.shelfZEnd - 0.12;
    var k = 0;
    for (var l = 0; l < SceneConfig.boardHeights.length; l++) {
      final y0 = SceneConfig.boardHeights[l] + 0.022;
      var z = SceneConfig.shelfZStart + 0.12;
      var run = 0;
      var item = items[(k + l) % items.length];
      var runLen = 3 + ((k + l) % 2);
      var runStart = true;
      while (true) {
        final spec = PackageSpec.of(item);
        if (z + spec.width > zEnd) break;
        final x = f.unitX + f.side * (d - 0.035 - spec.depth / 2);
        _places.add(
          _Place(item, x, y0 + spec.height / 2, z + spec.width / 2, f.side),
        );
        if (runStart) {
          (_tags[item.id] ??= []).add([
            f.unitX + f.side * (d + 0.017),
            SceneConfig.boardHeights[l] - 0.058,
            z + 0.11,
          ]);
          runStart = false;
        }
        z += spec.width + 0.015;
        run++;
        if (run >= runLen) {
          run = 0;
          k++;
          item = items[(k + l) % items.length];
          runLen = 3 + ((k + l) % 2);
          runStart = true;
          z += 0.03;
        }
      }
    }
  }

  /// One InstancedMesh per product (one draw call each) + one per price tag.
  Future<void> _buildProducts() async {
    final byProduct = <String, List<_Place>>{};
    for (final p in _places) {
      byProduct.putIfAbsent(p.product.id, () => []).add(p);
    }
    // draw labels and price tags only for what is really on a shelf
    await textures.ensureProducts(
      labels: byProduct.keys,
      tags: [..._tags.keys, ..._tagsZ.keys],
    );
    final m = three.Matrix4();
    final q = three.Quaternion();
    final pos = three.Vector3();
    final scale = three.Vector3(1, 1, 1);
    for (final entry in byProduct.entries) {
      final list = entry.value;
      final product = list.first.product;
      final spec = PackageSpec.of(product);
      final cluster = spec.cluster;
      final per = cluster == null ? 1 : cluster.length;
      final mesh = three.InstancedMesh(
        spec.geometry(),
        spec.material(product, textures),
        list.length * per,
      );
      mesh.name = 'product:${entry.key}';
      mesh.frustumCulled = false;
      var i = 0;
      final spots = <ProductSpot>[];
      for (final pl in list) {
        final yaw =
            (pl.faceZ ? 0.0 : (pl.side > 0 ? math.pi / 2 : -math.pi / 2)) +
            spec.labelYaw;
        q.setFromAxisAngle(three.Vector3(0, 1, 0), yaw);
        if (pl.tilt != 0 && cluster == null) {
          q.multiply(
            three.Quaternion().setFromAxisAngle(three.Vector3(1, 0, 0), pl.tilt),
          );
        }
        if (cluster == null) {
          pos.setValues(pl.x, pl.y, pl.z);
          scale.setValues(1, 1, 1);
          m.compose(pos, q, scale);
          mesh.setMatrixAt(i++, m);
        } else {
          final cy = math.cos(yaw), sy = math.sin(yaw);
          for (final o in cluster) {
            final lx = o[0], lz = o[2];
            pos.setValues(
              pl.x + lx * cy + lz * sy,
              pl.y - spec.height / 2 + spec.clusterBaseY + o[1],
              pl.z - lx * sy + lz * cy,
            );
            scale.setValues(1, 1, 1);
            m.compose(pos, q, scale);
            mesh.setMatrixAt(i++, m);
          }
        }
        spots.add(
          ProductSpot(
            product,
            three.Vector3(pl.x, pl.y, pl.z),
            pl.side,
            faceZ: pl.faceZ,
          ),
        );
      }
      mesh.instanceMatrix!.needsUpdate = true;
      _root.add(mesh);
      _out.groups[entry.key] = ProductGroup(mesh, spots, per);
    }

    // price tags with the product name and price, one instanced mesh per product
    q.setFromAxisAngle(three.Vector3(0, 1, 0), 0);
    scale.setValues(1, 1, 1);
    for (final e in _tags.entries) {
      final tex = textures.tag(e.key);
      if (tex == null) continue;
      final mat = three.MeshBasicMaterial({three.MaterialProperty.map: tex});
      final tags = three.InstancedMesh(
        SceneKit.box(0.012, 0.084, 0.2),
        mat,
        e.value.length,
      );
      tags.name = 'tag';
      tags.frustumCulled = false;
      for (var i = 0; i < e.value.length; i++) {
        pos.setValues(e.value[i][0], e.value[i][1], e.value[i][2]);
        m.compose(pos, q, scale);
        tags.setMatrixAt(i, m);
      }
      tags.instanceMatrix!.needsUpdate = true;
      _root.add(tags);
    }
    for (final e in _tagsZ.entries) {
      final tex = textures.tag(e.key);
      if (tex == null) continue;
      final tags = three.InstancedMesh(
        SceneKit.box(0.16, 0.068, 0.012),
        three.MeshBasicMaterial({three.MaterialProperty.map: tex}),
        e.value.length,
      );
      tags.name = 'tag';
      tags.frustumCulled = false;
      for (var i = 0; i < e.value.length; i++) {
        pos.setValues(e.value[i][0], e.value[i][1], e.value[i][2]);
        m.compose(pos, q, scale);
        tags.setMatrixAt(i, m);
      }
      tags.instanceMatrix!.needsUpdate = true;
      _root.add(tags);
    }
  }
}
