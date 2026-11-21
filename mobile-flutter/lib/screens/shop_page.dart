import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/api_results.dart';
import '../models/category.dart';
import '../providers/auth_provider.dart';
import '../providers/catalog_provider.dart';
import '../services/api_service.dart';
import '../widgets/app_image.dart';
import '../widgets/empty_state.dart';
import '../widgets/price_text.dart';
import '../widgets/product_card.dart';
import '../widgets/shop_filter_bar.dart';
import 'product_detail_page.dart';

/// Catalog screen: search with autocomplete suggestions, category filter,
/// sort and a paginated grid with a "Load more" footer.
class ShopPage extends StatefulWidget {
  const ShopPage({super.key, this.initialCategory, this.initialSort});

  final String? initialCategory;
  final String? initialSort;

  @override
  State<ShopPage> createState() => _ShopPageState();
}

/// Sort options supported by GET /api/products.
class ShopSort {
  const ShopSort._();

  static const Map<String, String> labels = {
    'newest': 'Newest first',
    'popular': 'Most popular',
    'price-asc': 'Price: low to high',
    'price-desc': 'Price: high to low',
    'rating': 'Top rated',
    'discount': 'Biggest discount',
  };
}

class _ShopPageState extends State<ShopPage> {
  final _searchController = TextEditingController();

  // ---- Search autocomplete (GET /api/products/suggest) ----------------------
  static const Duration _suggestDebounce = Duration(milliseconds: 300);
  Timer? _suggestTimer;
  bool _suggestLoading = false;
  bool _showSuggestions = false;
  List<SuggestedProduct> _suggestedProducts = [];
  List<Category> _suggestedCategories = [];

  @override
  void initState() {
    super.initState();
    final catalog = context.read<CatalogProvider>();
    if (widget.initialCategory != null) {
      catalog.setCategory(widget.initialCategory);
    }
    if (widget.initialSort != null &&
        ShopSort.labels.containsKey(widget.initialSort)) {
      catalog.setSort(widget.initialSort!);
    }
    // Load once for the embedded tab; standalone pushes (e.g. from Home with
    // a category) always refresh.
    final needsLoad = widget.initialCategory != null ||
        widget.initialSort != null ||
        (catalog.products.isEmpty && !catalog.loading);
    if (needsLoad) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) context.read<CatalogProvider>().fetchProducts();
      });
    }
    _searchController.addListener(_onSearchChanged);
  }

  @override
  void dispose() {
    _suggestTimer?.cancel();
    _searchController
      ..removeListener(_onSearchChanged)
      ..dispose();
    super.dispose();
  }

  void _onSearchChanged() {
    _suggestTimer?.cancel();
    final query = _searchController.text.trim();
    if (query.length < 2) {
      // The suggest endpoint ignores queries shorter than two characters.
      if (_showSuggestions || _suggestLoading) {
        setState(() {
          _showSuggestions = false;
          _suggestLoading = false;
          _suggestedProducts = [];
          _suggestedCategories = [];
        });
      }
      return;
    }
    _suggestTimer = Timer(_suggestDebounce, () => _fetchSuggestions(query));
  }

  Future<void> _fetchSuggestions(String query) async {
    if (!mounted) return;
    setState(() => _suggestLoading = true);
    try {
      final result =
          await context.read<AuthProvider>().api.suggestProducts(query);
      if (!mounted) return;
      // Discard stale responses (the user kept typing).
      if (_searchController.text.trim() != query) return;
      setState(() {
        _suggestedProducts = result.products;
        _suggestedCategories = result.categories;
        _showSuggestions = true;
        _suggestLoading = false;
      });
    } catch (_) {
      // Autocomplete is best-effort; never surface errors here.
      if (mounted) setState(() => _suggestLoading = false);
    }
  }

  void _hideSuggestions() {
    _suggestTimer?.cancel();
    if (mounted) {
      setState(() {
        _showSuggestions = false;
        _suggestLoading = false;
      });
    }
  }

  void _applyFilters(
    CatalogProvider catalog, {
    String? search,
    String? category,
    String? sort,
  }) {
    if (search != null) catalog.setSearch(search);
    if (category != null) catalog.setCategory(category);
    if (sort != null) catalog.setSort(sort);
    catalog.fetchProducts();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<CatalogProvider>(
      builder: (context, catalog, _) => Scaffold(
        appBar: AppBar(title: const Text('Shop')),
        body: Column(
          children: [
            ShopFilterBar(
              controller: _searchController,
              categories: catalog.categories,
              selectedCategory: catalog.category,
              selectedSort: catalog.sort,
              onSearch: (value) {
                _hideSuggestions();
                _applyFilters(catalog, search: value);
              },
              onCategorySelected: (slug) {
                _hideSuggestions();
                _applyFilters(catalog, category: slug);
              },
              onSortSelected: (sort) => _applyFilters(catalog, sort: sort),
            ),
            if (_showSuggestions || _suggestLoading)
              _buildSuggestionPanel(catalog),
            const Divider(height: 1),
            Expanded(child: _buildBody(catalog)),
          ],
        ),
      ),
    );
  }

  /// Autocomplete dropdown below the search bar: matching products (tap to
  /// open) and matching categories (tap to filter).
  Widget _buildSuggestionPanel(CatalogProvider catalog) {
    final theme = Theme.of(context);
    final empty = _suggestedProducts.isEmpty && _suggestedCategories.isEmpty;
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 8),
      child: _suggestLoading && empty
          ? const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator()),
            )
          : empty
              ? Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text(
                    'No matches — press search to look everywhere.',
                    style: theme.textTheme.bodySmall
                        ?.copyWith(color: theme.hintColor),
                  ),
                )
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (final category in _suggestedCategories)
                      ListTile(
                        dense: true,
                        contentPadding:
                            const EdgeInsets.symmetric(horizontal: 12),
                        leading: const Icon(Icons.category_outlined),
                        title: Text(
                          category.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: const Icon(Icons.arrow_forward, size: 16),
                        onTap: () {
                          _hideSuggestions();
                          _applyFilters(catalog, category: category.slug);
                        },
                      ),
                    for (final product in _suggestedProducts)
                      ListTile(
                        dense: true,
                        contentPadding:
                            const EdgeInsets.symmetric(horizontal: 12),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: SizedBox(
                            width: 38,
                            height: 38,
                            child: AppImage(url: product.image),
                          ),
                        ),
                        title: Text(
                          product.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: PriceText(
                          paise: product.price,
                          style: theme.textTheme.bodySmall
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        onTap: () {
                          _hideSuggestions();
                          Navigator.of(context).push(MaterialPageRoute(
                            builder: (_) =>
                                ProductDetailPage(slug: product.slug),
                          ));
                        },
                      ),
                  ],
                ),
    );
  }

  Widget _buildBody(CatalogProvider catalog) {
    if (catalog.loading && catalog.products.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (catalog.error != null && catalog.products.isEmpty) {
      return EmptyState(
        icon: Icons.cloud_off,
        title: 'Could not load products',
        message: catalog.error,
        actionLabel: 'Retry',
        onAction: () => catalog.fetchProducts(),
      );
    }
    if (catalog.products.isEmpty) {
      return const EmptyState(
        icon: Icons.search_off,
        title: 'No products found',
        message: 'Try a different search term or category filter.',
      );
    }
    return RefreshIndicator(
      onRefresh: () => catalog.fetchProducts(),
      child: CustomScrollView(
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            sliver: SliverGrid(
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 0.64,
              ),
              delegate: SliverChildBuilderDelegate(
                (context, index) =>
                    ProductCard(product: catalog.products[index]),
                childCount: catalog.products.length,
              ),
            ),
          ),
          if (catalog.loadingMore)
            const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              ),
            )
          else if (catalog.hasMore)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: OutlinedButton.icon(
                  onPressed: () => catalog.fetchProducts(reset: false),
                  icon: const Icon(Icons.expand_more),
                  label: const Text('Load more'),
                ),
              ),
            )
          else
            const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Center(
                  child: Text(
                    "You've seen all products",
                    style: TextStyle(color: Colors.grey),
                  ),
                ),
              ),
            ),
          const SliverToBoxAdapter(child: SizedBox(height: 24)),
        ],
      ),
    );
  }
}
