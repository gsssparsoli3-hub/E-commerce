import 'package:flutter/material.dart';

import '../models/product_variant.dart';

/// Variant picker for the product detail page: a heading (the variant group
/// name, e.g. "Storage") and a wrap of pills. Out-of-stock variants are
/// disabled and struck through.
class VariantSelector extends StatelessWidget {
  const VariantSelector({
    super.key,
    required this.variants,
    this.selectedId,
    required this.onSelected,
  });

  final List<ProductVariant> variants;
  final String? selectedId;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    if (variants.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    // Preserve the server ordering (position), newest groupings first.
    final ordered = [...variants]..sort((a, b) => a.position.compareTo(b.position));
    final heading =
        variants.first.groupName.trim().isEmpty ? 'Option' : variants.first.groupName.trim();
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            heading,
            style: theme.textTheme.bodyMedium
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            'Select an option',
            style: theme.textTheme.labelSmall
                ?.copyWith(color: theme.hintColor),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final variant in ordered) _chip(theme, variant),
            ],
          ),
        ],
      ),
    );
  }

  Widget _chip(ThemeData theme, ProductVariant variant) {
    final isSelected = variant.id == selectedId;
    final inStock = variant.inStock;
    return ChoiceChip(
      label: Text(
        variant.label,
        style: inStock
            ? null
            : const TextStyle(decoration: TextDecoration.lineThrough),
      ),
      selected: isSelected,
      onSelected: inStock ? (_) => onSelected(variant.id) : null,
      visualDensity: VisualDensity.compact,
    );
  }
}
