import 'package:flutter/foundation.dart';

import '../models/product.dart';

/// Tracks the products the customer recently viewed ("Recently viewed" shelf
/// on the home tab).
///
/// This is intentionally local-only and in-memory: the app deliberately keeps
/// no persistence dependency (sessions are in-memory too), so the shelf
/// starts empty on a cold start and fills up as the customer browses. At most
/// [_maxItems] products are kept, most recent first.
class RecentlyViewedProvider extends ChangeNotifier {
  static const int _maxItems = 12;

  final List<Product> _items = [];

  /// Most-recently-viewed products, newest first (unmodifiable).
  List<Product> get items => List.unmodifiable(_items);

  /// Records a product visit: moves it to the front and trims the list.
  void add(Product product) {
    _items.removeWhere((item) => item.id == product.id);
    _items.insert(0, product);
    if (_items.length > _maxItems) {
      _items.removeRange(_maxItems, _items.length);
    }
    notifyListeners();
  }

  /// Clears the history.
  void clear() {
    if (_items.isEmpty) return;
    _items.clear();
    notifyListeners();
  }
}
