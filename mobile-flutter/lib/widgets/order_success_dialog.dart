import 'package:flutter/material.dart';

import '../models/api_results.dart';
import '../services/api_service.dart';

/// Post-order success dialog. COD orders confirm cash on delivery; Razorpay
/// orders were already paid and verified in-app by the time this shows.
Future<void> showOrderSuccessDialog(
  BuildContext context, {
  required PlaceOrderResult result,
  required String method,
}) async {
  final total = ApiService.formatINR(result.order.total);
  final orderNumber = result.order.orderNumber;
  final message = method == 'COD'
      ? 'Your order #$orderNumber has been placed. Pay $total in cash on '
          'delivery.'
      : 'Payment of $total received — order #$orderNumber is confirmed. '
          "We'll notify you as it progresses.";
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (dialogContext) => AlertDialog(
      icon: Icon(Icons.check_circle, color: Colors.green.shade600, size: 52),
      title: method == 'COD' ? const Text('Order placed!') : const Text('Payment successful!'),
      content: Text(message),
      actions: [
        FilledButton(
          onPressed: () => Navigator.of(dialogContext).pop(),
          child: const Text('View my orders'),
        ),
      ],
    ),
  );
}
