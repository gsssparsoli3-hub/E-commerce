import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/product.dart';
import '../providers/auth_provider.dart';
import '../providers/catalog_provider.dart';
import '../providers/notifications_provider.dart';
import '../providers/recently_viewed_provider.dart';
import '../providers/settings_provider.dart';
import '../widgets/announcement_bar.dart';
import '../widgets/category_chip.dart';
import '../widgets/empty_state.dart';
import '../widgets/product_card.dart';
import '../widgets/section_header.dart';
import 'notifications_page.dart';
import 'shop_page.dart';

/// Home tab: announcement bar, greeting, category chips, featured picks,
/// bestsellers and a "Recently viewed" shelf. Pull-to-refresh reloads the
/// shelves.
class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<CatalogProvider>().loadHome();
    });
  }

  void _openShop({String? category, String sort = 'newest'}) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => ShopPage(initialCategory: category, initialSort: sort),
    ));
  }

  void _openNotifications() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const NotificationsPage()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final catalog = context.watch<CatalogProvider>();
    final settings = context.watch<SettingsProvider>().settings;
    final user = context.watch<AuthProvider>().user;
    final authed = context.watch<AuthProvider>().isAuthed;
    final unread = context.watch<NotificationsProvider>().unread;
    final recentlyViewed = context.watch<RecentlyViewedProvider>().items;
    final announcement = settings?.announcement;

    final showSpinner = catalog.homeLoading &&
        catalog.featured.isEmpty &&
        catalog.bestsellers.isEmpty;
    final showError = catalog.homeError != null &&
        catalog.featured.isEmpty &&
        catalog.bestsellers.isEmpty;

    return Scaffold(
      appBar: AppBar(
        title: Text(settings?.siteName ?? 'Shoperic'),
        actions: [
          if (authed)
            IconButton(
              onPressed: _openNotifications,
              icon: Badge.count(
                count: unread,
                isLabelVisible: unread > 0,
                child: const Icon(Icons.notifications_outlined),
              ),
              tooltip: 'Notifications',
            ),
          IconButton(
            onPressed: _openShop,
            icon: const Icon(Icons.search),
            tooltip: 'Browse the shop',
          ),
        ],
      ),
      body: showSpinner
          ? const Center(child: CircularProgressIndicator())
          : showError
              ? EmptyState(
                  icon: Icons.cloud_off,
                  title: 'Could not load the store',
                  message: catalog.homeError,
                  actionLabel: 'Retry',
                  onAction: () => context.read<CatalogProvider>().loadHome(),
                )
              : RefreshIndicator(
                  onRefresh: () => context.read<CatalogProvider>().loadHome(),
                  child: ListView(
                    children: [
                      if (announcement != null) AnnouncementBar(text: announcement),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              user == null || user.firstName.isEmpty
                                  ? 'Welcome back'
                                  : 'Hi ${user.firstName}',
                              style: theme.textTheme.headlineSmall
                                  ?.copyWith(fontWeight: FontWeight.w800),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              (settings?.tagline ?? '').isEmpty
                                  ? 'Fresh picks for you today'
                                  : settings!.tagline,
                              style: theme.textTheme.bodySmall
                                  ?.copyWith(color: theme.hintColor),
                            ),
                          ],
                        ),
                      ),
                      SectionHeader(title: 'Shop by Category'),
                      _buildCategories(catalog),
                      SectionHeader(
                        title: 'Featured Picks',
                        onViewAll: () => _openShop(sort: 'newest'),
                      ),
                      _productGrid(catalog.featured),
                      SectionHeader(
                        title: 'Bestsellers',
                        onViewAll: () => _openShop(sort: 'popular'),
                      ),
                      _productGrid(catalog.bestsellers),
                      _buildRecentlyViewed(theme, recentlyViewed),
                      const SizedBox(height: 24),
                    ],
                  ),
                ),
    );
  }

  Widget _buildCategories(CatalogProvider catalog) {
    if (catalog.categories.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 106,
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        scrollDirection: Axis.horizontal,
        itemCount: catalog.categories.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (context, index) =>
            CategoryChip(category: catalog.categories[index]),
      ),
    );
  }

  Widget _productGrid(List<Product> products) {
    if (products.isEmpty) return const SizedBox.shrink();
    return GridView.count(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      crossAxisCount: 2,
      mainAxisSpacing: 12,
      crossAxisSpacing: 12,
      childAspectRatio: 0.66,
      children: [for (final product in products) ProductCard(product: product)],
    );
  }

  /// "Recently viewed" shelf: horizontal cards of the products the customer
  /// opened recently (local-only). Shows a compact hint while still empty.
  Widget _buildRecentlyViewed(ThemeData theme, List<Product> products) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(title: 'Recently Viewed'),
        if (products.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                Icon(Icons.history, size: 18, color: theme.hintColor),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Products you open will show up here for quick access.',
                    style: theme.textTheme.bodySmall
                        ?.copyWith(color: theme.hintColor),
                  ),
                ),
              ],
            ),
          )
        else
          SizedBox(
            height: 250,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              scrollDirection: Axis.horizontal,
              itemCount: products.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) => SizedBox(
                width: 155,
                child: ProductCard(product: products[index]),
              ),
            ),
          ),
      ],
    );
  }
}
