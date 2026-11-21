import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/order.dart';
import '../models/return_request.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import 'app_image.dart';
import 'money_row.dart';
import 'quantity_stepper.dart';

/// Opens the "Return or replace items" bottom sheet for a DELIVERED order.
///
/// The customer picks items (checkboxes with quantity steppers), one reason
/// and an optional comment; the refund preview updates live. On submit the
/// request is created via POST /api/returns and [onSubmitted] is invoked.
Future<void> showReturnRequestSheet(
  BuildContext context, {
  required Order order,
  required VoidCallback onSubmitted,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (_) => _ReturnRequestSheet(order: order, onSubmitted: onSubmitted),
  );
}

class _ReturnRequestSheet extends StatefulWidget {
  const _ReturnRequestSheet({required this.order, required this.onSubmitted});

  final Order order;
  final VoidCallback onSubmitted;

  @override
  State<_ReturnRequestSheet> createState() => _ReturnRequestSheetState();
}

class _ReturnRequestSheetState extends State<_ReturnRequestSheet> {
  final Set<String> _selectedItemIds = {};
  final Map<String, int> _quantities = {};
  String? _reason;
  String? _error;
  bool _submitting = false;
  final _commentController = TextEditingController();

  ApiService get _api => context.read<AuthProvider>().api;

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  int get _refundPreview {
    var total = 0;
    for (final item in widget.order.items) {
      if (_selectedItemIds.contains(item.id)) {
        total += item.price * (_quantities[item.id] ?? 1);
      }
    }
    return total;
  }

  bool get _canSubmit =>
      !_submitting && _reason != null && _selectedItemIds.isNotEmpty;

  Future<void> _submit() async {
    if (!_canSubmit) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await _api.createReturn(
        orderId: widget.order.id,
        reason: _reason!,
        comment: _commentController.text.trim(),
        items: [
          for (final item in widget.order.items)
            if (_selectedItemIds.contains(item.id))
              ReturnLineInput(
                orderItemId: item.id,
                quantity: _quantities[item.id] ?? 1,
              ),
        ],
      );
      if (!mounted) return;
      Navigator.of(context).pop();
      widget.onSubmitted();
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _submitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Return or replace items',
                    style: theme.textTheme.titleLarge
                        ?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                IconButton(
                  onPressed: _submitting ? null : () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            Text(
              'Order #${widget.order.orderNumber} · '
              'eligible until ${_windowEndLabel()}',
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: theme.hintColor),
            ),
            const SizedBox(height: 12),
            Text(
              'Pick the items to return',
              style:
                  theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            for (final item in widget.order.items) _itemTile(context, item),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: _reason,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Reason for return',
                prefixIcon: Icon(Icons.help_outline),
                isDense: true,
                border: OutlineInputBorder(),
              ),
              items: [
                for (final entry in returnReasonLabels.entries)
                  DropdownMenuItem(value: entry.key, child: Text(entry.value)),
              ],
              onChanged: _submitting
                  ? null
                  : (value) => setState(() => _reason = value),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _commentController,
              enabled: !_submitting,
              maxLines: 2,
              maxLength: 500,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                labelText: 'Anything else we should know? (optional)',
                isDense: true,
                border: OutlineInputBorder(),
              ),
            ),
            const Divider(height: 24),
            MoneyRow(
              label: 'Refund to original payment method',
              value: ApiService.formatINR(_refundPreview),
              emphasized: true,
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  _error!,
                  style:
                      TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _canSubmit ? _submit : null,
              icon: const Icon(Icons.assignment_return_outlined),
              label: _submitting
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Submit return request'),
            ),
          ],
        ),
      ),
    );
  }

  String _windowEndLabel() {
    final delivered = widget.order.deliveredAt;
    if (delivered == null) return '';
    final end = delivered.add(const Duration(days: Order.returnWindowDays));
    return '${end.day}/${end.month}/${end.year}';
  }

  Widget _itemTile(BuildContext context, OrderItem item) {
    final theme = Theme.of(context);
    final selected = _selectedItemIds.contains(item.id);
    final quantity = _quantities[item.id] ?? 1;
    return CheckboxListTile(
      value: selected,
      dense: true,
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      onChanged: _submitting
          ? null
          : (value) => setState(() {
                if (value == true) {
                  _selectedItemIds.add(item.id);
                  _quantities[item.id] = 1;
                } else {
                  _selectedItemIds.remove(item.id);
                  _quantities.remove(item.id);
                }
              }),
      title: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: SizedBox(
              width: 38,
              height: 38,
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
                  '${ApiService.formatINR(item.price)} each'
                  '${item.variantLabel != null ? ' · ${item.variantLabel}' : ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelSmall
                      ?.copyWith(color: theme.hintColor),
                ),
              ],
            ),
          ),
        ],
      ),
      subtitle: selected
          ? Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(
                children: [
                  Text(
                    'Qty',
                    style: theme.textTheme.labelSmall
                        ?.copyWith(color: theme.hintColor),
                  ),
                  const SizedBox(width: 8),
                  QuantityStepper(
                    value: quantity,
                    max: item.quantity,
                    onChanged: (value) =>
                        setState(() => _quantities[item.id] = value),
                  ),
                ],
              ),
            )
          : Text(
              'Delivered: ${item.quantity}',
              style: theme.textTheme.labelSmall
                  ?.copyWith(color: theme.hintColor),
            ),
    );
  }
}
