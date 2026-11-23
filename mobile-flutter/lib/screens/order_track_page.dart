import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../models/order.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../utils.dart';
import '../widgets/app_image.dart';
import '../widgets/empty_state.dart';
import '../widgets/money_row.dart';
import '../widgets/order_status_chip.dart';
import '../widgets/order_timeline.dart';
import '../widgets/price_text.dart';
import '../widgets/return_request_sheet.dart';

/// Order tracking screen: status, items (with variant labels), shipment
/// details with the courier tracking link, and the full event timeline
/// (oldest first, newest last).
class OrderTrackPage extends StatefulWidget {
  const OrderTrackPage({super.key, required this.orderId});

  /// The order id or order number.
  final String orderId;

  @override
  State<OrderTrackPage> createState() => _OrderTrackPageState();
}

class _OrderTrackPageState extends State<OrderTrackPage> {
  Order? _order;
  bool _loading = true;
  String? _error;
  bool _cancelling = false;

  ApiService get _api => context.read<AuthProvider>().api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final order = await _api.fetchOrder(widget.orderId);
      if (!mounted) return;
      setState(() {
        _order = order;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  Future<void> _openTrackingLink() async {
    final order = _order;
    final url = order?.trackingUrl;
    if (order == null || url == null) return;
    await showModalBottomSheet<void>(
      context: context,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Track shipment',
                  style: theme.textTheme.titleMedium
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  [
                    if (order.courierName != null) order.courierName!,
                    if (order.trackingNumber != null)
                      'AWB ${order.trackingNumber}',
                  ].join(' · '),
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: theme.hintColor),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: theme.dividerColor.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: SelectableText(
                    url,
                    style: theme.textTheme.bodySmall,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Open this link in your browser to follow the shipment.',
                  style: theme.textTheme.labelSmall
                      ?.copyWith(color: theme.hintColor),
                ),
                const SizedBox(height: 12),
                FilledButton.tonalIcon(
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: url));
                    Navigator.of(sheetContext).pop();
                    // Use the page context: the sheet context is gone after pop.
                    if (mounted) showSnack(context, 'Tracking link copied');
                  },
                  icon: const Icon(Icons.copy),
                  label: const Text('Copy tracking link'),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _confirmCancel() async {
    final order = _order;
    if (order == null || _cancelling) return;
    final confirmed = await confirmDialog(
      context,
      title: 'Cancel this order?',
      message:
          'Order #${order.orderNumber} will be cancelled and the items '
          'returned to stock. This cannot be undone.',
      confirmLabel: 'Cancel order',
      cancelLabel: 'Keep it',
      destructive: true,
    );
    if (!confirmed) return;
    setState(() => _cancelling = true);
    try {
      await _api.cancelOrder(order.id);
      if (!mounted) return;
      showSnack(context, 'Order #${order.orderNumber} was cancelled.');
      _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    return Scaffold(
      appBar: AppBar(title: const Text('Track Order')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? EmptyState(
                  icon: Icons.cloud_off,
                  title: 'Could not load this order',
                  message: _error,
                  actionLabel: 'Retry',
                  onAction: _load,
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      _statusCard(context, order!),
                      const SizedBox(height: 12),
                      _itemsCard(context, order),
                      if (order.courierName != null ||
                          order.trackingNumber != null ||
                          order.trackingUrl != null) ...[
                        const SizedBox(height: 12),
                        _shipmentCard(context, order),
                      ],
                      const SizedBox(height: 12),
                      _timelineCard(context, order),
                      const SizedBox(height: 12),
                      _summaryCard(context, order),
                      const SizedBox(height: 12),
                      if (order.canReturn)
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.tonalIcon(
                            onPressed: () => showReturnRequestSheet(
                              context,
                              order: order,
                              onSubmitted: _load,
                            ),
                            icon:
                                const Icon(Icons.assignment_return_outlined),
                            label: const Text('Return or replace items'),
                          ),
                        ),
                      if (order.canCancel)
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton.icon(
                            onPressed: _cancelling ? null : _confirmCancel,
                            style: OutlinedButton.styleFrom(
                              foregroundColor:
                                  Theme.of(context).colorScheme.error,
                              side: BorderSide(
                                  color: Theme.of(context).colorScheme.error),
                            ),
                            icon: const Icon(Icons.close),
                            label: const Text('Cancel order'),
                          ),
                        ),
                      const SizedBox(height: 24),
                    ],
                  ),
                ),
    );
  }

  Widget _card(Widget child) => Card(
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: child,
        ),
      );

  Widget _cardTitle(ThemeData theme, IconData icon, String title) => Row(
        children: [
          Icon(icon, color: theme.colorScheme.primary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              title,
              style: theme.textTheme.titleMedium
                  ?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      );

  Widget _statusCard(BuildContext context, Order order) {
    final theme = Theme.of(context);
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _cardTitle(theme, Icons.receipt_long_outlined,
              'Order #${order.orderNumber}'),
          const SizedBox(height: 10),
          Row(
            children: [
              OrderStatusChip(status: order.status),
              const SizedBox(width: 8),
              Text(
                order.paymentMethod == 'COD'
                    ? 'Cash on Delivery · ${order.paymentStatus}'
                    : 'Razorpay · ${order.paymentStatus}',
                style: theme.textTheme.labelSmall
                    ?.copyWith(color: theme.hintColor),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            'Placed ${DateFormat('d MMM yyyy, h:mm a').format(order.createdAt)}',
            style: theme.textTheme.bodySmall
                ?.copyWith(color: theme.hintColor),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Total',
                  style: theme.textTheme.titleSmall
                      ?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
              PriceText(
                paise: order.total,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: theme.colorScheme.primary,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _itemsCard(BuildContext context, Order order) {
    final theme = Theme.of(context);
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _cardTitle(theme, Icons.shopping_bag_outlined, 'Items'),
          const SizedBox(height: 4),
          for (final item in order.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: SizedBox(
                      width: 46,
                      height: 46,
                      child: AppImage(url: item.image),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        if (item.variantLabel != null)
                          Text(
                            item.variantLabel!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: theme.colorScheme.primary,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        Text(
                          'Qty: ${item.quantity}',
                          style: theme.textTheme.labelSmall
                              ?.copyWith(color: theme.hintColor),
                        ),
                      ],
                    ),
                  ),
                  PriceText(
                    paise: item.lineTotal,
                    style: theme.textTheme.bodySmall
                        ?.copyWith(fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _shipmentCard(BuildContext context, Order order) {
    final theme = Theme.of(context);
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _cardTitle(theme, Icons.local_shipping_outlined, 'Shipment'),
          const SizedBox(height: 8),
          if (order.courierName != null)
            Text(
              'Courier: ${order.courierName}',
              style: theme.textTheme.bodySmall,
            ),
          if (order.trackingNumber != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: SelectableText(
                'AWB / Tracking number: ${order.trackingNumber}',
                style: theme.textTheme.bodySmall,
              ),
            ),
          if (order.trackingUrl != null) ...[
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: FilledButton.tonalIcon(
                onPressed: _openTrackingLink,
                icon: const Icon(Icons.open_in_new),
                label: const Text('Track shipment'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _timelineCard(BuildContext context, Order order) {
    final theme = Theme.of(context);
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _cardTitle(theme, Icons.timeline_outlined, 'Timeline'),
          const SizedBox(height: 12),
          if (order.events.isEmpty)
            Text(
              'No updates yet. We will notify you as the order progresses.',
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: theme.hintColor),
            )
          else
            EventTimeline(
              entries: [
                for (final event in order.events)
                  TimelineEntry(
                    label: event.value ?? event.type,
                    time: event.createdAt,
                    note: event.note,
                    color: _eventColor(event.type, event.value),
                    meta: event.createdBy == null ||
                            event.createdBy == 'customer'
                        ? null
                        : 'by ${event.createdBy}',
                  ),
              ],
            ),
        ],
      ),
    );
  }

  Color _eventColor(String type, String? value) {
    switch (type) {
      case 'STATUS':
        return orderStatusColor(value ?? '');
      case 'PAYMENT':
        return Colors.green;
      case 'TRACKING':
        return Colors.blue;
      default:
        return Colors.blueGrey;
    }
  }

  Widget _summaryCard(BuildContext context, Order order) {
    final theme = Theme.of(context);
    return _card(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _cardTitle(theme, Icons.payments_outlined, 'Payment Summary'),
          const SizedBox(height: 8),
          MoneyRow(
              label: 'Subtotal', value: ApiService.formatINR(order.subtotal)),
          if (order.discount > 0)
            MoneyRow(
              label: 'Discount'
                  '${order.couponCode != null ? ' (${order.couponCode})' : ''}',
              value: '-${ApiService.formatINR(order.discount)}',
              credit: true,
            ),
          MoneyRow(
            label: 'Shipping',
            value: order.shipping == 0
                ? 'FREE'
                : ApiService.formatINR(order.shipping),
            credit: order.shipping == 0,
          ),
          MoneyRow(
            label: 'Total',
            value: ApiService.formatINR(order.total),
            emphasized: true,
          ),
        ],
      ),
    );
  }
}
