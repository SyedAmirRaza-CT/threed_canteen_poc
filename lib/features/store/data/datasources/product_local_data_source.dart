import 'package:injectable/injectable.dart';

import '../../../../core/constants/app_constants.dart';
import '../models/category_model.dart';
import 'menu_products.dart';
import '../models/product_model.dart';

/// Local, JSON-shaped menu. A remote data source can replace it later
/// without touching the domain or presentation layers.
abstract class ProductDataSource {
  Future<List<CategoryModel>> fetchCategories();
  Future<List<ProductModel>> fetchProducts();
  Future<String> submitOrder(Map<String, int> quantitiesByProductId);
}

@LazySingleton(as: ProductDataSource)
class ProductLocalDataSource implements ProductDataSource {
  int _orderSeq = 1000;

  Future<void> _latency() => Future<void>.delayed(
    const Duration(milliseconds: AppConstants.fakeLatencyMs),
  );

  @override
  Future<List<CategoryModel>> fetchCategories() async {
    await _latency();
    return _categories.map(CategoryModel.fromJson).toList();
  }

  @override
  Future<List<ProductModel>> fetchProducts() async {
    await _latency();
    return _products.map(ProductModel.fromJson).toList();
  }

  @override
  Future<String> submitOrder(Map<String, int> quantitiesByProductId) async {
    await _latency();
    _orderSeq++;
    return '#$_orderSeq';
  }

  static const _categories = <Map<String, dynamic>>[
    {'id': 'bakery', 'name': 'Bakery', 'emoji': '🍰', 'color': 0xEC6FA1},
    {'id': 'meals', 'name': 'Meals & Pasta', 'emoji': '🍛', 'color': 0xD9531E},
    {'id': 'fast', 'name': 'Pizza & Burgers', 'emoji': '🍕', 'color': 0xF2662C},
    {'id': 'drinks', 'name': 'Drinks', 'emoji': '🥤', 'color': 0x2D9CDB},
    {'id': 'snacks', 'name': 'Snacks', 'emoji': '🍿', 'color': 0xF2B01E},
    {'id': 'fruits', 'name': 'Fruits', 'emoji': '🍎', 'color': 0x3BB273},
    {'id': 'dairy', 'name': 'Dairy & Frozen', 'emoji': '🥛', 'color': 0x8E6CEF},
  ];

  static const _products = <Map<String, dynamic>>[
    ...menuProducts,
    // Bakery
    {
      'id': 'pineapple_pastry',
      'name': 'Pineapple Pastry',
      'categoryId': 'bakery',
      'emoji': '🍍',
      'price': 95,
      'calories': 340,
      'stock': 7,
      'kind': 'cake',
      'color': 0xF3E6B8,
      'accent': 0xFFC93C,
      'isVeg': true,
      // shown as the plated showcase cake (assets/models/showcase/cake_slices.glb)
      'displayModel': 'cake_slices',
      'description': 'Two slices of light vanilla sponge layered with whipped cream and juicy pineapple, finished with a dark chocolate garnish.',
      'ingredients': [
        'Vanilla sponge',
        'Whipped cream',
        'Pineapple',
        'Dark chocolate',
        'Sugar',
      ],
    },
    {
      'id': 'cake',
      'name': 'Chocolate Cake',
      'categoryId': 'bakery',
      'emoji': '🍰',
      'price': 120,
      'calories': 410,
      'stock': 6,
      'kind': 'cake',
      'color': 0x5B3A29,
      'accent': 0xFF8FB8,
      'isVeg': true,
      // shown as two plated slices in the showcase (assets/models/showcase/chocolate_cake_slices.glb)
      'displayModel': 'chocolate_cake_slices',
      'description': 'Layers of moist chocolate sponge and chocolate cream under a glossy ganache glaze, finished with piped rosettes and white chocolate discs.',
      'ingredients': [
        'Flour',
        'Cocoa',
        'Sugar',
        'Butter',
        'Eggs',
        'White chocolate',
      ],
    },
    {
      'id': 'choc_chunk_cookies',
      'name': 'Choco Chunk Oat Cookies',
      'categoryId': 'bakery',
      'emoji': '🍪',
      'price': 70,
      'calories': 210,
      'stock': 10,
      'kind': 'tub',
      'color': 0xB88445,
      'accent': 0x3B2314,
      'isVeg': true,
      // shown in the showcase (assets/models/showcase/oatmeal_cookies.glb)
      'displayModel': 'oatmeal_cookies',
      'description':
          'Rough, golden oatmeal cookies loaded with dark chocolate chunks.',
      'ingredients': [
        'Rolled oats',
        'Flour',
        'Butter',
        'Brown sugar',
        'Dark chocolate',
      ],
    },
    {
      'id': 'oat_cookies',
      'name': 'Oatmeal Cookies',
      'categoryId': 'bakery',
      'emoji': '🍪',
      'price': 55,
      'calories': 180,
      'stock': 18,
      'kind': 'tub',
      'color': 0xDDB46A,
      'accent': 0x9A6B32,
      'isVeg': true,
      // shown in the showcase (assets/models/showcase/oat_cookie_stack.glb)
      'displayModel': 'oat_cookie_stack',
      'description':
          'Thick, crumbly oatmeal cookies baked pale golden with rolled oats.',
      'ingredients': ['Rolled oats', 'Flour', 'Butter', 'Sugar', 'Eggs'],
    },
    {
      'id': 'digestive_biscuits',
      'name': 'Digestive Biscuits',
      'categoryId': 'bakery',
      'emoji': '🍘',
      'price': 45,
      'calories': 140,
      'stock': 20,
      'kind': 'tub',
      'color': 0xD9A867,
      'accent': 0x8C5E2B,
      'isVeg': true,
      // shown in the showcase (assets/models/showcase/digestive_biscuits.glb)
      'displayModel': 'digestive_biscuits',
      'description':
          'Round, lightly sweet wholemeal biscuits with a crisp golden bite.',
      'ingredients': [
        'Wholemeal flour',
        'Butter',
        'Sugar',
        'Oats',
        'Baking soda',
      ],
    },
    {
      'id': 'fruit_muffin',
      'name': 'Fruit Muffin',
      'categoryId': 'bakery',
      'emoji': '🧁',
      'price': 60,
      'calories': 290,
      'stock': 6,
      'kind': 'cupcake',
      'color': 0xE8B352,
      'accent': 0xC62828,
      'isVeg': true,
      // shown as the muffin in the showcase (assets/models/showcase/fruit_muffin.glb)
      'displayModel': 'fruit_muffin',
      'description': 'A soft golden muffin baked with juicy red fruit pieces, in a polka-dot paper cup.',
      'ingredients': ['Flour', 'Butter', 'Eggs', 'Sugar', 'Mixed fruit'],
    },
    {
      'id': 'choc_donut',
      'name': 'Chocolate Sprinkle Donut',
      'categoryId': 'bakery',
      'emoji': '🍩',
      'price': 65,
      'calories': 290,
      'stock': 9,
      'kind': 'tub',
      'color': 0x3A2018,
      'accent': 0xE8A33C,
      'isVeg': true,
      // shown on plates in the showcase (assets/models/showcase/choc_donut.glb): one unit per stock item
      'displayModel': 'choc_donut',
      'description': 'Soft ring donut dipped in dark chocolate glaze and finished with rainbow sprinkles.',
      'ingredients': ['Flour', 'Sugar', 'Yeast', 'Dark chocolate', 'Sprinkles'],
    },
    {
      'id': 'walnut_brownie',
      'name': 'Walnut Brownie',
      'categoryId': 'bakery',
      'emoji': '🍫',
      'price': 75,
      'calories': 330,
      'stock': 13,
      'kind': 'tub',
      'color': 0x4A2A18,
      'accent': 0xD9A862,
      'isVeg': true,
      // shown on plates in the showcase (assets/models/showcase/walnut_brownie.glb): one unit per stock item
      'displayModel': 'walnut_brownie',
      'description':
          'Dense, fudgy chocolate brownie topped with crunchy walnut pieces.',
      'ingredients': ['Dark chocolate', 'Butter', 'Eggs', 'Sugar', 'Walnuts'],
    },
    {
      'id': 'puff_pastry',
      'name': 'Puff Pastry',
      'categoryId': 'bakery',
      'emoji': '🥐',
      'price': 50,
      'calories': 240,
      'stock': 9,
      'kind': 'tub',
      'color': 0xE5A24B,
      'accent': 0xF6D58E,
      'isVeg': true,
      // shown on plates in the showcase (assets/models/showcase/puff_pastry.glb): one unit per stock item
      'displayModel': 'puff_pastry',
      'description':
          'Round, golden puff pastry with a thousand crisp buttery layers.',
      'ingredients': ['Flour', 'Butter', 'Salt', 'Water'],
    },
    {
      'id': 'nankhatai',
      'name': 'Nankhatai',
      'categoryId': 'bakery',
      'emoji': '🍪',
      'price': 40,
      'calories': 120,
      'stock': 15,
      'kind': 'tub',
      'color': 0xF2D58F,
      'accent': 0xC99A4E,
      'isVeg': true,
      // shown on plates in the showcase (assets/models/showcase/nankhatai.glb): one unit per stock item
      'displayModel': 'nankhatai',
      'description': 'Traditional Indian butter cookie: crumbly, cracked on top and melt-in-the-mouth.',
      'ingredients': ['Flour', 'Ghee', 'Sugar', 'Gram flour', 'Cardamom'],
    },
    // Pizza & burgers
    // Drinks
    {
      'id': 'cola',
      'name': 'Cola Can',
      'categoryId': 'drinks',
      'emoji': '🥤',
      'price': 40,
      'calories': 140,
      'stock': 30,
      'kind': 'can',
      'color': 0xD32F2F,
      'accent': 0xFFFFFF,
      'isVeg': true,
      'description': 'Ice-cold fizzy cola, 330 ml.',
      'ingredients': ['Carbonated water', 'Sugar', 'Caramel colour'],
    },
    {
      'id': 'oj',
      'name': 'Orange Juice',
      'categoryId': 'drinks',
      'emoji': '🧃',
      'price': 55,
      'calories': 110,
      'stock': 18,
      'kind': 'bottle',
      'color': 0xFF9A1F,
      'accent': 0x3BB273,
      'isVeg': true,
      'description': 'Freshly squeezed style orange juice, 300 ml.',
      'ingredients': ['Orange', 'Water', 'Vitamin C'],
    },
    {
      'id': 'water',
      'name': 'Mineral Water',
      'categoryId': 'drinks',
      'emoji': '💧',
      'price': 20,
      'calories': 0,
      'stock': 40,
      'kind': 'bottle',
      'color': 0x9FD8F5,
      'accent': 0x1E88E5,
      'isVeg': true,
      'description': 'Pure mineral water, 500 ml.',
      'ingredients': ['Water', 'Minerals'],
    },
    // Snacks
    {
      'id': 'chips',
      'name': 'Potato Chips',
      'categoryId': 'snacks',
      'emoji': '🥔',
      'price': 30,
      'calories': 160,
      'stock': 25,
      'kind': 'chips',
      'color': 0xF2B01E,
      'accent': 0xD32F2F,
      'isVeg': true,
      'description': 'Crunchy salted potato chips.',
      'ingredients': ['Potato', 'Sunflower oil', 'Salt'],
    },
    {
      'id': 'choco',
      'name': 'Choco Bar',
      'categoryId': 'snacks',
      'emoji': '🍫',
      'price': 50,
      'calories': 230,
      'stock': 22,
      'kind': 'bar',
      'color': 0x6B3E26,
      'accent': 0xE53935,
      'isVeg': true,
      'description': 'Milk chocolate bar with a caramel centre.',
      'ingredients': ['Cocoa', 'Milk', 'Sugar', 'Caramel'],
    },
    {
      'id': 'cookies',
      'name': 'Choco Chip Cookies',
      'categoryId': 'snacks',
      'emoji': '🍪',
      'price': 65,
      'calories': 290,
      'stock': 16,
      'kind': 'tub',
      'color': 0xD9A066,
      'accent': 0x5B3A29,
      'isVeg': true,
      'description': 'Crumbly cookies loaded with chocolate chips.',
      'ingredients': ['Flour', 'Butter', 'Chocolate chips'],
    },
    {
      'id': 'nachos',
      'name': 'Cheesy Nachos',
      'categoryId': 'snacks',
      'emoji': '🌮',
      'price': 75,
      'calories': 340,
      'stock': 13,
      'kind': 'chips',
      'color': 0xFF7043,
      'accent': 0xFFD54F,
      'isVeg': true,
      'description': 'Corn nachos with a tangy cheese flavour.',
      'ingredients': ['Corn', 'Cheese powder', 'Spices'],
    },
    // Fruits
    {
      'id': 'apple',
      'name': 'Red Apple',
      'categoryId': 'fruits',
      'emoji': '🍎',
      'price': 25,
      'calories': 95,
      'stock': 35,
      'kind': 'fruit',
      'color': 0xD62828,
      'accent': 0x4C9A2A,
      'isVeg': true,
      'description': 'Crisp and sweet red apple.',
      'ingredients': ['Apple'],
    },
    {
      'id': 'banana',
      'name': 'Banana',
      'categoryId': 'fruits',
      'emoji': '🍌',
      'price': 15,
      'calories': 105,
      'stock': 40,
      'kind': 'banana',
      'color': 0xFFD93D,
      'accent': 0x7A5C1E,
      'isVeg': true,
      'description': 'Naturally sweet, rich in potassium.',
      'ingredients': ['Banana'],
    },
    {
      'id': 'orange',
      'name': 'Orange',
      'categoryId': 'fruits',
      'emoji': '🍊',
      'price': 20,
      'calories': 62,
      'stock': 30,
      'kind': 'fruit',
      'color': 0xFF8C1A,
      'accent': 0x4C9A2A,
      'isVeg': true,
      'description': 'Juicy and full of vitamin C.',
      'ingredients': ['Orange'],
    },
    {
      'id': 'plum',
      'name': 'Plum',
      'categoryId': 'fruits',
      'emoji': '🍇',
      'price': 35,
      'calories': 46,
      'stock': 20,
      'kind': 'fruit',
      'color': 0x7B2D8E,
      'accent': 0x4C9A2A,
      'isVeg': true,
      'description': 'Sweet-tart plums, great as a snack.',
      'ingredients': ['Plum'],
    },
    // Dairy & frozen
    {
      'id': 'milk',
      'name': 'Fresh Milk',
      'categoryId': 'dairy',
      'emoji': '🥛',
      'price': 32,
      'calories': 150,
      'stock': 24,
      'kind': 'carton',
      'color': 0xF5F5F5,
      'accent': 0x2D9CDB,
      'isVeg': true,
      'description': 'Full-cream fresh milk, 500 ml.',
      'ingredients': ['Milk'],
    },
    {
      'id': 'yogurt',
      'name': 'Strawberry Yogurt',
      'categoryId': 'dairy',
      'emoji': '🍓',
      'price': 45,
      'calories': 120,
      'stock': 17,
      'kind': 'tub',
      'color': 0xFF7FA1,
      'accent': 0xFFFFFF,
      'isVeg': true,
      'description': 'Creamy yogurt with strawberry bits.',
      'ingredients': ['Milk', 'Strawberry', 'Cultures'],
    },
    {
      'id': 'icecream',
      'name': 'Vanilla Ice Cream',
      'categoryId': 'dairy',
      'emoji': '🍦',
      'price': 70,
      'calories': 210,
      'stock': 12,
      'kind': 'iceCream',
      'color': 0xFFF1C1,
      'accent': 0xD9A066,
      'isVeg': true,
      'description': 'Smooth vanilla ice cream in a crunchy cone.',
      'ingredients': ['Milk', 'Cream', 'Vanilla', 'Wafer cone'],
    },
    {
      'id': 'cheese',
      'name': 'Cheese Block',
      'categoryId': 'dairy',
      'emoji': '🧀',
      'price': 95,
      'calories': 400,
      'stock': 10,
      'kind': 'bar',
      'color': 0xFFC83D,
      'accent': 0xFFE08A,
      'isVeg': true,
      'description': 'Aged cheddar block, 200 g.',
      'ingredients': ['Milk', 'Salt', 'Rennet'],
    },
  ];
}
