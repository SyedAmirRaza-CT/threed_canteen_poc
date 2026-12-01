import 'package:flutter/foundation.dart' show debugPrint;
import 'package:three_js/three_js.dart' as three;

import '../../domain/entities/product.dart';
import 'product_package.dart';
import 'scene_config.dart';
import 'showcase_all.dart';

/// Loads every GLB model the store is built from. A model that fails to load
/// is simply missing, and the builder falls back to code-built shapes for it.
///
/// Files are made by tool/gen_models.js and tool/gen_shelf_glb.js and live in
/// assets/models/ (products in assets/models/products/).
class ModelLibrary {
  ModelLibrary._(this.models, this.productCount);

  /// Scene models by file name (without .glb).
  final Map<String, three.Object3D> models;

  /// How many product shapes were loaded from GLB.
  final int productCount;

  /// Sub-folder of assets/models/ each scene model lives in
  /// (environment, furniture, fixtures, lighting, decor, characters, showcase).
  static const folderOf = <String, String>{
    'floor_herringbone': 'environment',
    'ceiling': 'environment',
    'wallpaper_wall': 'environment',
    'window': 'environment',
    'curtain': 'environment',
    'outside_ground': 'environment',
    'booth_sofa': 'furniture',
    'table_round': 'furniture',
    'table_square': 'furniture',
    'chair_green': 'furniture',
    'bench': 'furniture',
    'shelf_half': 'fixtures',
    'service_counter': 'fixtures',
    'checkout_counter': 'fixtures',
    'counter_wing': 'fixtures',
    'wall_display': 'fixtures',
    'fridge_bay_36': 'fixtures',
    'fridge_bay_29': 'fixtures',
    'water_dispenser': 'fixtures',
    'gate': 'fixtures',
    'ac_cassette': 'fixtures',
    'lamp': 'lighting',
    'counter_lamp': 'lighting',
    'pendant_globe': 'lighting',
    'pendant_cone': 'lighting',
    'linear_light': 'lighting',
    'plant': 'decor',
    'planter': 'decor',
    'tree': 'decor',
    'chef': 'characters',
    'cake_slices': 'showcase',
    'fruit_muffin': 'showcase',
    'oatmeal_cookies': 'showcase',
    'oat_cookie_stack': 'showcase',
    'digestive_biscuits': 'showcase',
    'chocolate_cake_slices': 'showcase',
    'puff_pastry': 'showcase',
    'nankhatai': 'showcase',
    'choc_donut': 'showcase',
    'walnut_brownie': 'showcase',
  };

  static const _names = [
    'shelf_half',
    'service_counter',
    'fridge_bay_36',
    'fridge_bay_29',
    'chef',
    'gate',
    'checkout_counter',
    'plant',
    'outside_ground',
    'tree',
    'planter',
    'bench',
    'lamp',
    'counter_lamp',
    'wall_display',
    'counter_wing',
    'cake_slices',
    'fruit_muffin',
    'oatmeal_cookies',
    'oat_cookie_stack',
    'digestive_biscuits',
    'chocolate_cake_slices',
    'puff_pastry',
    'nankhatai',
    'choc_donut',
    'walnut_brownie',
    // café environment (tool/gen_environment_glb.js)
    'floor_herringbone',
    'ceiling',
    'ac_cassette',
    'wallpaper_wall',
    'window',
    'curtain',
    'booth_sofa',
    'table_round',
    'table_square',
    'chair_green',
    'pendant_globe',
    'pendant_cone',
    'linear_light',
    'water_dispenser',
  ];

  static Future<ModelLibrary> load() async {
    final models = <String, three.Object3D>{};
    for (final n in [..._names, ...allShowcaseModels]) {
      // aisle shelves and fridge bays are only needed when the aisles are on
      if (!SceneConfig.showAisles &&
          (n == 'shelf_half' || n.startsWith('fridge_bay'))) {
        continue;
      }
      final scene = await _scene(
        'assets/models/${folderOf[n] ?? 'showcase'}/$n.glb',
      );
      if (scene != null) models[n] = scene;
    }
    // products: only the shape comes from the file, the printed label is
    // still drawn in code, so the geometry is handed to PackageSpec.
    var products = 0;
    for (final k in ProductKind.values) {
      final scene = await _scene('assets/models/products/${k.name}.glb');
      three.BufferGeometry? geo;
      scene?.traverse((o) {
        if (geo == null && o is three.Mesh) geo = o.geometry;
      });
      if (geo != null) {
        PackageSpec.glbGeometry[k] = geo!;
        products++;
      }
    }
    return ModelLibrary._(models, products);
  }

  static Future<three.Object3D?> _scene(String asset) async {
    try {
      return (await three.GLTFLoader().fromAsset(asset))?.scene;
    } catch (e) {
      debugPrint('GLB failed ($asset): $e');
      return null;
    }
  }
}
