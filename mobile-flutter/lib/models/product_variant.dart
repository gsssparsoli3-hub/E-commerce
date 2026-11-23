/// One selectable variant of a product, e.g. "128 GB" in group "Storage".
///
/// Product detail responses include `variants` (active only; may be empty or
/// absent for simple products). [priceDelta] is INTEGER PAISE relative to the
/// product's base price and may be negative.
class ProductVariant {
  const ProductVariant({
    required this.id,
    required this.label,
    this.groupName = '',
    this.sku,
    this.priceDelta = 0,
    required this.stock,
    this.position = 0,
  });

  final String id;
  final String label;
  final String groupName; // e.g. "Storage"; heading falls back to "Option"
  final String? sku;
  final int priceDelta; // paise, added to the product's base price
  final int stock;
  final int position; // server-side sort order (lower comes first)

  bool get inStock => stock > 0;

  factory ProductVariant.fromJson(Map<String, dynamic> json) => ProductVariant(
        id: json['id']?.toString() ?? '',
        label: json['label'] as String? ?? '',
        groupName: json['groupName'] as String? ?? '',
        sku: json['sku'] as String?,
        priceDelta: _toInt(json['priceDelta']),
        stock: _toInt(json['stock']),
        position: _toInt(json['position']),
      );
}

int _toInt(dynamic value) =>
    value is num ? value.toInt() : int.tryParse('$value') ?? 0;
