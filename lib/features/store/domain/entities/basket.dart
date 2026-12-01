import '../../../../core/constants/app_constants.dart';
import 'product.dart';

class BasketLine {
  const BasketLine(this.product, this.quantity);
  final Product product;
  final int quantity;

  int get total => product.price * quantity;
  int get calories => product.calories * quantity;
}

/// The shopper's basket. Pure business logic (stock caps, totals, tax).
class Basket {
  final Map<String, BasketLine> _lines = {};

  /// Units already bought in earlier orders, by product id. They are gone from
  /// the counter for good, so they also come off every product's stock.
  final Map<String, int> _sold = {};

  /// Units of [p] bought in earlier orders.
  int soldOf(Product p) => _sold[p.id] ?? 0;

  /// Stock still on the counter, not counting what is in the basket.
  int availableStock(Product p) => p.stock - soldOf(p);

  /// Units gone from the counter per product id: bought earlier plus in the basket.
  Map<String, int> get taken => {
    ..._sold,
    for (final l in _lines.values)
      l.product.id: (_sold[l.product.id] ?? 0) + l.quantity,
  };

  List<BasketLine> get lines => _lines.values.toList(growable: false);
  bool get isEmpty => _lines.isEmpty;

  int quantityOf(Product p) => _lines[p.id]?.quantity ?? 0;

  /// How many more of [p] can still be added.
  int remaining(Product p) => availableStock(p) - quantityOf(p);

  int get itemCount => _lines.values.fold(0, (a, l) => a + l.quantity);
  int get subtotal => _lines.values.fold(0, (a, l) => a + l.total);
  int get tax => (subtotal * AppConstants.taxRate).round();
  int get total => subtotal + tax;
  int get totalCalories => _lines.values.fold(0, (a, l) => a + l.calories);

  /// Adds up to [quantity] items (capped by stock). Returns how many were added.
  int add(Product p, [int quantity = 1]) {
    final canAdd = quantity.clamp(0, remaining(p));
    if (canAdd == 0) return 0;
    _lines[p.id] = BasketLine(p, quantityOf(p) + canAdd);
    return canAdd;
  }

  void decrement(Product p) {
    final q = quantityOf(p);
    if (q <= 1) {
      _lines.remove(p.id);
    } else {
      _lines[p.id] = BasketLine(p, q - 1);
    }
  }

  void remove(Product p) => _lines.remove(p.id);

  void clear() => _lines.clear();

  /// The order went through: what was in the basket is sold for good.
  void commit() {
    for (final l in _lines.values) {
      _sold[l.product.id] = (_sold[l.product.id] ?? 0) + l.quantity;
    }
    _lines.clear();
  }
}
