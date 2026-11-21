import 'product.dart';

/// A line item in the customer's cart (from /api/cart).
///
/// When the line is for a specific product variant, [variantId] holds the
/// variant's id ("" for products without variants) and [variantLabel] its
/// human label (e.g. "128 GB"). The embedded product's [Product.price] is the
/// variant-adjusted unit price (base + priceDelta) — money math is unchanged.
class CartItem {
  const CartItem({
    required this.id,
    required this.quantity,
    required this.product,
    this.variantId = '',
    this.variantLabel,
  });

  /// Server-side cart item id (used to update/remove the line).
  final String id;
  final int quantity;
  final Product product;
  final String variantId; // "" when the product has no variants
  final String? variantLabel;

  /// Line total in paise.
  int get lineTotal => product.price * quantity;

  factory CartItem.fromJson(Map<String, dynamic> json) => CartItem(
        id: json['id']?.toString() ?? '',
        quantity: json['quantity'] is num ? (json['quantity'] as num).toInt() : 1,
        product: json['product'] is Map
            ? Product.fromJson((json['product'] as Map).cast<String, dynamic>())
            : Product.fromJson(const {}),
        variantId: json['variantId']?.toString() ?? '',
        variantLabel: (json['variantLabel'] as String?)?.isNotEmpty == true
            ? json['variantLabel'] as String?
            : null,
      );
}
