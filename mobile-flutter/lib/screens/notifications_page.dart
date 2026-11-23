import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/app_notification.dart';
import '../providers/auth_provider.dart';
import '../providers/notifications_provider.dart';
import '../services/api_service.dart';
import '../utils.dart';
import '../widgets/empty_state.dart';
import 'auth_page.dart';
import 'order_track_page.dart';
import 'orders_page.dart';
import 'product_detail_page.dart';
import 'returns_page.dart';

/// Notification center: filterable list with unread indicators, relative
/// timestamps, mark-as-read (per row and all at once) and link navigation.
class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key});

  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

/// Filter chips offered on the notifications list; null means "all".
const Map<String, String> _notificationTypeFilters = {
  'ORDER': 'Orders',
  'RETURN': 'Returns',
  'STOCK': 'Stock',
  'SYSTEM': 'System',
};

class _NotificationsPageState extends State<NotificationsPage> {
  String? _filter; // null = all

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (context.read<AuthProvider>().isAuthed) {
        context.read<NotificationsProvider>().refresh();
      }
    });
  }

  Future<void> _markAllRead() async {
    try {
      await context.read<NotificationsProvider>().markAllRead();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  void _openNotification(AppNotification notification) {
    final notifications = context.read<NotificationsProvider>();
    // Mark-as-read is best effort; don't block navigation on it.
    unawaited(notifications.markRead(notification));
    final link = notification.link;
    if (link == null || link.isEmpty) return;
    if (link.startsWith('/track/')) {
      final id = link.substring('/track/'.length);
      if (id.isEmpty) return;
      Navigator.of(context)
          .push(MaterialPageRoute(builder: (_) => OrderTrackPage(orderId: id)));
    } else if (link.startsWith('/product/')) {
      final slug = link.substring('/product/'.length);
      if (slug.isEmpty) return;
      Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => ProductDetailPage(slug: slug)));
    } else if (link.startsWith('/returns')) {
      Navigator.of(context)
          .push(MaterialPageRoute(builder: (_) => const ReturnsPage()));
    } else if (link.startsWith('/orders')) {
      Navigator.of(context)
          .push(MaterialPageRoute(builder: (_) => const OrdersPage()));
    }
  }

  @override
  Widget build(BuildContext context) {
    final authed = context.watch<AuthProvider>().isAuthed;
    final notifications = context.watch<NotificationsProvider>();
    final theme = Theme.of(context);

    final visible = _filter == null
        ? notifications.items
        : notifications.items
            .where((item) => item.type == _filter)
            .toList();

    Widget body;
    if (!authed) {
      body = EmptyState(
        icon: Icons.lock_outline,
        title: 'Sign in to view your notifications',
        actionLabel: 'Sign in',
        onAction: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => const AuthPage()),
        ),
      );
    } else if (notifications.loading && notifications.items.isEmpty) {
      body = const Center(child: CircularProgressIndicator());
    } else if (notifications.error != null && notifications.items.isEmpty) {
      body = EmptyState(
        icon: Icons.cloud_off,
        title: 'Could not load notifications',
        message: notifications.error,
        actionLabel: 'Retry',
        onAction: () => notifications.refresh(),
      );
    } else if (visible.isEmpty) {
      body = EmptyState(
        icon: Icons.notifications_none,
        title: _filter == null
            ? 'No notifications yet'
            : 'No ${_notificationTypeFilters[_filter]!.toLowerCase()} '
                'notifications',
        message: 'Order updates, returns and stock alerts will show up here.',
      );
    } else {
      body = RefreshIndicator(
        onRefresh: () => notifications.refresh(),
        child: ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: visible.length,
          separatorBuilder: (_, __) => const SizedBox(height: 8),
          itemBuilder: (context, index) =>
              _notificationTile(theme, visible[index]),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (authed && notifications.unread > 0)
            TextButton.icon(
              onPressed: _markAllRead,
              icon: const Icon(Icons.done_all, size: 18),
              label: const Text('Mark all read'),
            ),
        ],
      ),
      body: authed
          ? Column(
              children: [
                SizedBox(
                  height: 48,
                  child: ListView.separated(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    scrollDirection: Axis.horizontal,
                    itemCount: _notificationTypeFilters.length + 1,
                    separatorBuilder: (_, __) => const SizedBox(width: 8),
                    itemBuilder: (context, index) {
                      if (index == 0) {
                        return Center(
                          child: ChoiceChip(
                            label: const Text('All'),
                            selected: _filter == null,
                            onSelected: (_) =>
                                setState(() => _filter = null),
                          ),
                        );
                      }
                      final type =
                          _notificationTypeFilters.keys.elementAt(index - 1);
                      return Center(
                        child: ChoiceChip(
                          label: Text(_notificationTypeFilters[type]!),
                          selected: _filter == type,
                          onSelected: (_) => setState(() => _filter = type),
                        ),
                      );
                    },
                  ),
                ),
                Expanded(child: body),
              ],
            )
          : body,
    );
  }

  Widget _notificationTile(ThemeData theme, AppNotification notification) {
    final icon = switch (notification.type) {
      'ORDER' => Icons.receipt_long_outlined,
      'RETURN' => Icons.assignment_return_outlined,
      'STOCK' => Icons.notifications_active_outlined,
      _ => Icons.info_outline,
    };
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        onTap: () => _openNotification(notification),
        leading: CircleAvatar(
          backgroundColor:
              theme.colorScheme.primary.withOpacity(notification.read ? 0.06 : 0.14),
          child: Icon(icon,
              color: notification.read
                  ? theme.hintColor
                  : theme.colorScheme.primary,
              size: 20),
        ),
        title: Row(
          children: [
            Expanded(
              child: Text(
                notification.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall?.copyWith(
                  fontWeight:
                      notification.read ? FontWeight.w500 : FontWeight.w800,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              timeAgo(notification.createdAt),
              style: theme.textTheme.labelSmall
                  ?.copyWith(color: theme.hintColor),
            ),
          ],
        ),
        subtitle: Row(
          children: [
            Expanded(
              child: Text(
                notification.body,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
              ),
            ),
            if (!notification.read) ...[
              const SizedBox(width: 8),
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: theme.colorScheme.primary,
                ),
              ),
            ],
          ],
        ),
        isThreeLine: true,
      ),
    );
  }
}
