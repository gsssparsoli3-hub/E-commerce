import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../models/return_request.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../utils.dart';
import '../widgets/app_image.dart';
import '../widgets/empty_state.dart';
import '../widgets/order_timeline.dart';
import '../widgets/return_status_chip.dart';
import 'auth_page.dart';

/// Return requests (RMA): status chips, returned items, refund amount, the
/// event timeline and cancel-while-REQUESTED support.
class ReturnsPage extends StatefulWidget {
  const ReturnsPage({super.key});

  @override
  State<ReturnsPage> createState() => _ReturnsPageState();
}

class _ReturnsPageState extends State<ReturnsPage> {
  List<ReturnRequest> _returns = [];
  bool _loading = true;
  String? _error;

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
      final returns = await _api.fetchReturns();
      if (!mounted) return;
      setState(() {
        _returns = returns;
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

  Future<void> _confirmCancel(ReturnRequest ret) async {
    final confirmed = await confirmDialog(
      context,
      title: 'Cancel this return request?',
      message:
          'The return request for order #${ret.orderNumber} will be '
          'withdrawn. This cannot be undone.',
      confirmLabel: 'Cancel request',
      cancelLabel: 'Keep it',
      destructive: true,
    );
    if (!confirmed) return;
    try {
      await _api.cancelReturn(ret.id);
      if (!mounted) return;
      showSnack(context, 'Return request cancelled.');
      _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final authed = context.watch<AuthProvider>().isAuthed;
    Widget body;
    if (!authed) {
      body = EmptyState(
        icon: Icons.lock_outline,
        title: 'Sign in to view your returns',
        actionLabel: 'Sign in',
        onAction: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => const AuthPage()),
        ),
      );
    } else if (_loading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_error != null) {
      body = EmptyState(
        icon: Icons.cloud_off,
        title: 'Could not load your returns',
        message: _error,
        actionLabel: 'Retry',
        onAction: _load,
      );
    } else if (_returns.isEmpty) {
      body = const EmptyState(
        icon: Icons.assignment_return_outlined,
        title: 'No return requests',
        message: 'Returns you request from a delivered order will show up '
            'here.',
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: _returns.length,
          separatorBuilder: (_, __) => const SizedBox(height: 12),
          itemBuilder: (context, index) =>
              _ReturnCard(ret: _returns[index], onCancel: _confirmCancel),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('My Returns')),
      body: body,
    );
  }
}

/// Expandable return request card: header with status chip; reason, comment,
/// items, refund and the event timeline when expanded.
class _ReturnCard extends StatelessWidget {
  const _ReturnCard({required this.ret, required this.onCancel});

  final ReturnRequest ret;
  final ValueChanged<ReturnRequest> onCancel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      child: Theme(
        data: theme.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
          title: Text(
            'Order #${ret.orderNumber}',
            style: theme.textTheme.titleSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          subtitle: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 6),
              Row(
                children: [
                  ReturnStatusChip(status: ret.status),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      ApiService.formatINR(ret.refundAmount),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelSmall
                          ?.copyWith(color: theme.hintColor),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                ret.reasonLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 2),
              Text(
                DateFormat('d MMM yyyy, h:mm a').format(ret.createdAt),
                style: theme.textTheme.labelSmall
                    ?.copyWith(color: theme.hintColor),
              ),
            ],
          ),
          children: [
            for (final item in ret.items) _itemTile(context, item),
            const Divider(height: 24),
            _row(
              theme,
              'Refund to original payment method',
              ApiService.formatINR(ret.refundAmount),
            ),
            if (ret.comment != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  '"${ret.comment}"',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: theme.hintColor, fontStyle: FontStyle.italic),
                ),
              ),
            if (ret.adminNote != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  'Store note: ${ret.adminNote}',
                  style: theme.textTheme.bodySmall,
                ),
              ),
            if (ret.events.isNotEmpty) ...[
              const Divider(height: 24),
              EventTimeline(
                entries: [
                  for (final event in ret.events)
                    TimelineEntry(
                      label: event.status,
                      time: event.createdAt,
                      note: event.note,
                    ),
                ],
              ),
            ],
            if (ret.canCancel)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: OutlinedButton.icon(
                  onPressed: () => onCancel(ret),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: theme.colorScheme.error,
                    side: BorderSide(color: theme.colorScheme.error),
                  ),
                  icon: const Icon(Icons.close, size: 18),
                  label: const Text('Cancel return request'),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _row(ThemeData theme, String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(
          children: [
            Expanded(
              child: Text(
                label,
                style:
                    theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
              ),
            ),
            Text(
              value,
              style: theme.textTheme.bodySmall
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
          ],
        ),
      );

  Widget _itemTile(BuildContext context, ReturnItemLine item) {
    final theme = Theme.of(context);
    return Padding(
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
                Text(
                  'Qty: ${item.quantity} of ${item.orderedQuantity}',
                  style: theme.textTheme.labelSmall
                      ?.copyWith(color: theme.hintColor),
                ),
              ],
            ),
          ),
          Text(
            ApiService.formatINR(item.amount),
            style: theme.textTheme.bodySmall
                ?.copyWith(fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
