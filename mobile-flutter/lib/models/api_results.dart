import 'category.dart';
import 'order.dart';
import 'product.dart';
import 'user.dart';

/// Result of a successful login/register: the user plus their bearer token.
class AuthResult {
  const AuthResult({required this.user, required this.token});

  final User user;
  final String token;
}

/// One page of products from /api/products, with pagination metadata.
class PaginatedProducts {
  const PaginatedProducts({
    required this.products,
    required this.page,
    required this.pages,
    required this.total,
  });

  final List<Product> products;
  final int page;
  final int pages;
  final int total;

  bool get hasMore => page < pages;
}

/// A product detail response: the product plus related products.
class ProductDetailResult {
  const ProductDetailResult({required this.product, required this.related});

  final Product product;
  final List<Product> related;
}

/// One lightweight product match from GET /api/products/suggest (search
/// autocomplete): no full product payload, just enough to render a row.
class SuggestedProduct {
  const SuggestedProduct({
    required this.id,
    required this.name,
    required this.slug,
    required this.price,
    this.image,
  });

  final String id;
  final String name;
  final String slug;
  final int price; // paise
  final String? image;

  factory SuggestedProduct.fromJson(Map<String, dynamic> json) =>
      SuggestedProduct(
        id: json['id']?.toString() ?? '',
        name: json['name'] as String? ?? '',
        slug: json['slug'] as String? ?? '',
        price: json['price'] is num ? (json['price'] as num).toInt() : 0,
        image: (json['image'] as String?)?.isNotEmpty == true
            ? json['image'] as String?
            : null,
      );
}

/// Response of GET /api/products/suggest: matching products and categories.
class ProductSuggestResult {
  const ProductSuggestResult({required this.products, required this.categories});

  final List<SuggestedProduct> products;
  final List<Category> categories;
}

/// A validated coupon (from POST /api/coupons/validate).
class CouponResult {
  const CouponResult({required this.code, required this.discount});

  final String code;
  final int discount; // paise
}

/// Razorpay session info returned when placing a RAZORPAY order: used to
/// open the native checkout and then verify the payment server-side.
class RazorpayInfo {
  const RazorpayInfo({
    required this.keyId,
    required this.orderId,
    required this.amount,
  });

  final String keyId;
  final String orderId;
  final int amount; // paise

  factory RazorpayInfo.fromJson(Map<String, dynamic> json) => RazorpayInfo(
        keyId: json['keyId']?.toString() ?? '',
        orderId: json['orderId']?.toString() ?? '',
        amount: json['amount'] is num
            ? (json['amount'] as num).toInt()
            : int.tryParse('${json['amount']}') ?? 0,
      );
}

/// Result of placing an order.
class PlaceOrderResult {
  const PlaceOrderResult({required this.order, this.razorpay});

  final Order order;
  final RazorpayInfo? razorpay;
}
