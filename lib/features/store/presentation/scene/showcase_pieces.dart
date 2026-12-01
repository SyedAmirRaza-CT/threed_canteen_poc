/// The plated displays standing on the counter cabinets.
///
/// Each model (`assets/models/showcase/MODEL.glb`) has one set of meshes per
/// unit, named `unit1_*`, `unit2_*`, ... The product's stock equals that unit
/// count and the store hides the highest units first as stock is bought.
/// Hand-made pieces are listed here; the generated menu items are in
/// menu_pieces.dart (made by tool/gen_menu_glb.js).
class ShowcasePiece {
  const ShowcasePiece(this.model, this.productId, this.zone, this.scale);

  /// GLB name in assets/models/showcase (without .glb).
  final String model;

  /// The product bought by tapping this display.
  final String productId;

  /// Counter section (key of [showcaseSections]) the piece belongs to.
  final String zone;

  /// Extra size on top of the automatic fit.
  final double scale;
}

/// One labelled shelf of a counter cabinet.
class ShowcaseSection {
  const ShowcaseSection(this.side, this.shelf, this.title);

  /// Cabinet: -1 left, 1 right.
  final int side;

  /// Shelf, 0 = bottom.
  final int shelf;
  final String title;
}

/// Where each kind of food stands. A shelf is one section, with its sign on the
/// back wall at the left end; a crowded shelf gets a second, raised, back row.
const showcaseSections = <String, ShowcaseSection>{
  'cakes': ShowcaseSection(-1, 2, 'Cakes & Pastries'),
  'bakes': ShowcaseSection(-1, 1, 'Donuts, Muffins & Breads'),
  'cookies': ShowcaseSection(-1, 0, 'Cookies & Savoury Bites'),
  'fast': ShowcaseSection(1, 2, 'Pizza, Burgers & Sandwiches'),
  'meals': ShowcaseSection(1, 1, 'Meals & Pasta'),
  'drinks': ShowcaseSection(1, 0, 'Drinks, Fruit & Desserts'),
};

const showcasePieces = <ShowcasePiece>[
  ShowcasePiece('cake_slices', 'pineapple_pastry', 'cakes', 1.0), // 7
  ShowcasePiece('chocolate_cake_slices', 'cake', 'cakes', 1.0), // 6
  ShowcasePiece('puff_pastry', 'puff_pastry', 'bakes', 1.0), // 9
  ShowcasePiece('fruit_muffin', 'fruit_muffin', 'bakes', 1.0), // 6
  ShowcasePiece('choc_donut', 'choc_donut', 'bakes', 1.0), // 9
  ShowcasePiece('walnut_brownie', 'walnut_brownie', 'bakes', 1.0), // 13
  ShowcasePiece('nankhatai', 'nankhatai', 'cookies', 1.0), // 15
  ShowcasePiece('oat_cookie_stack', 'oat_cookies', 'cookies', 1.0), // 18
  ShowcasePiece(
    'digestive_biscuits',
    'digestive_biscuits',
    'cookies',
    1.0,
  ), // 20
  ShowcasePiece('oatmeal_cookies', 'choc_chunk_cookies', 'cookies', 1.0), // 10
];

/// Width and half height (metres, before scaling) of each hand-made display.
const showcaseDims = <String, (double, double)>{
  'cake_slices': (0.34, 0.07),
  'chocolate_cake_slices': (0.3, 0.062),
  'puff_pastry': (0.39, 0.059),
  'nankhatai': (0.325, 0.037),
  'fruit_muffin': (0.416, 0.057),
  'choc_donut': (0.39, 0.056),
  'walnut_brownie': (0.377, 0.036),
  'oat_cookie_stack': (0.351, 0.053),
  'digestive_biscuits': (0.39, 0.058),
  'oatmeal_cookies': (0.377, 0.036),
};
