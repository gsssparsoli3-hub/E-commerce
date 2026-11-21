import 'package:flutter/material.dart';

import '../models/app_settings.dart';

/// Payment method chooser for checkout. Both COD and Razorpay (native,
/// in-app checkout) are supported.
class PaymentOptions extends StatelessWidget {
  const PaymentOptions({
    super.key,
    required this.settings,
    required this.method,
    required this.onChanged,
  });

  final AppSettings? settings;
  final String method; // 'COD' | 'RAZORPAY'
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final codEnabled = settings?.codEnabled ?? true;
    final razorpayEnabled = settings?.razorpayEnabled ?? false;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.payments_outlined, color: theme.colorScheme.primary),
                const SizedBox(width: 8),
                Text(
                  'Payment Method',
                  style: theme.textTheme.titleMedium
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
              ],
            ),
            if (!codEnabled && !razorpayEnabled)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'No payment methods are available right now. Please contact support.',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: theme.hintColor),
                ),
              )
            else ...[
              if (codEnabled)
                RadioListTile<String>(
                  value: 'COD',
                  groupValue: method,
                  onChanged: (value) {
                    if (value != null) onChanged(value);
                  },
                  title: const Text('Cash on Delivery'),
                  subtitle: const Text('Pay in cash when your order arrives'),
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                ),
              if (razorpayEnabled)
                RadioListTile<String>(
                  value: 'RAZORPAY',
                  groupValue: method,
                  onChanged: (value) {
                    if (value != null) onChanged(value);
                  },
                  title: const Text('Razorpay (Online)'),
                  subtitle: const Text(
                      'Pay securely with cards, UPI, netbanking and wallets'),
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                ),
              if (method == 'RAZORPAY')
                Container(
                  margin: const EdgeInsets.only(top: 4),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.green.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.green.shade200),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.lock_outline, color: Colors.green.shade800),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'You will be asked to complete the payment right '
                          'after placing the order. Your payment is verified '
                          'securely before the order is confirmed.',
                          style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
