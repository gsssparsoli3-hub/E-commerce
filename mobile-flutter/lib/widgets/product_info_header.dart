import 'package:flutter/material.dart';

import '../models/product.dart';
import '../models/product_variant.dart';
import 'price_text.dart';
import 'quantity_stepper.dart';
import 'star_rating.dart';

/// Product headline block: category, name, rating, price/MRP/discount,
/// stock status and the quantity stepper.
///
/// [variant] is the currently selected variant (null while a variant product
/// has no option picked yet): the displayed price/mrp/stock switch to the
/// variant-adjusted values when one is selected.
class ProductInfoHeader extends StatelessWidget {
  const ProductInfoHeader({
    super.key,
    required this.product,
    required this.quantity,
    required this.onQuantityChanged,
    this.variant,
  });

  final Product product;
  final int quantity;
  final ValueChanged<int> onQuantityChanged;
  final ProductVariant? variant;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final product = this.product;
    final delta = variant?.priceDelta ?? 0;
    final price = product.price + delta;
    final mrp = product.mrp + delta;
    // While a variant product has no option picked, availability is unknown.
    final awaitingSelection = product.hasVariants && variant == null;
    final stock = variant != null ? variant!.stock : product.stock;
    final inStock = stock > 0;
    final stockColor =
        awaitingSelection ? theme.hintColor : (inStock ? Colors.green : theme.colorScheme.error);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (product.category != null) ...[
            Text(
              product.category!.name.toUpperCase(),
              style: theme.textTheme.labelSmall?.copyWith(
                fontWeight: FontWeight.w700,
                letterSpacing: 1,
                color: theme.colorScheme.primary,
              ),
            ),
            const SizedBox(height: 4),
          ],
          Text(
            product.name,
            style: theme.textTheme.titleLarge
                ?.copyWith(fontWeight: FontWeight.w700, height: 1.3),
          ),
          if (variant != null) ...[
            const SizedBox(height: 2),
            Text(
              variant!.label,
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: theme.hintColor),
            ),
          ],
          const SizedBox(height: 8),
          Row(
            children: [
              StarRating(rating: product.rating, size: 16),
              const SizedBox(width: 6),
              Text(
                product.rating.toStringAsFixed(1),
                style: theme.textTheme.bodySmall
                    ?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(width: 4),
              Text(
                '(${product.reviewCount} reviews)',
                style: theme.textTheme.bodySmall
                    ?.copyWith(color: theme.hintColor),
              ),
              if (product.soldCount > 0) ...[
                const SizedBox(width: 8),
                Text(
                  '· ${product.soldCount} sold',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: theme.hintColor),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              PriceText(
                paise: price,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: theme.colorScheme.primary,
                ),
              ),
              if (mrp > price) ...[
                const SizedBox(width: 8),
                PriceText(
                  paise: mrp,
                  style: theme.textTheme.titleSmall?.copyWith(
                    decoration: TextDecoration.lineThrough,
                    color: theme.hintColor,
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                  decoration: BoxDecoration(
                    color: Colors.green.shade50,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    '${product.discountPercent}% OFF',
                    style: TextStyle(
                      color: Colors.green.shade700,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Icon(
                awaitingSelection
                    ? Icons.help_outline
                    : (inStock ? Icons.check_circle : Icons.cancel),
                size: 18,
                color: stockColor,
              ),
              const SizedBox(width: 6),
              Text(
                awaitingSelection
                    ? 'Select an option to check availability'
                    : (inStock
                        ? (stock <= 5
                            ? 'Only $stock left in stock'
                            : 'In stock')
                        : 'Out of stock'),
                style: theme.textTheme.bodyMedium
                    ?.copyWith(fontWeight: FontWeight.w600, color: stockColor),
              ),
            ],
          ),
          if (inStock && !awaitingSelection)
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: Row(
                children: [
                  Text(
                    'Quantity',
                    style: theme.textTheme.bodyMedium
                        ?.copyWith(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(width: 16),
                  QuantityStepper(
                    value: quantity,
                    max: stock,
                    onChanged: onQuantityChanged,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
