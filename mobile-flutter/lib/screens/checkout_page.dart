import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/address.dart';
import '../models/api_results.dart';
import '../models/app_settings.dart';
import '../providers/auth_provider.dart';
import '../providers/cart_provider.dart';
import '../providers/settings_provider.dart';
import '../services/api_service.dart';
import '../services/razorpay_service.dart';
import '../utils.dart';
import '../widgets/address_form_sheet.dart';
import '../widgets/checkout_address_section.dart';
import '../widgets/empty_state.dart';
import '../widgets/order_success_dialog.dart';
import '../widgets/order_summary_card.dart';
import '../widgets/payment_options.dart';
import 'orders_page.dart';

/// Checkout: address selection (with add/delete), payment method, order
/// summary and Place Order. Razorpay orders open the native gateway checkout
/// and are verified server-side; COD is confirmed directly.
class CheckoutPage extends StatefulWidget {
  const CheckoutPage({super.key});

  @override
  State<CheckoutPage> createState() => _CheckoutPageState();
}

class _CheckoutPageState extends State<CheckoutPage> {
  List<Address> _addresses = [];
  Address? _selected;
  bool _loading = true;
  String? _error;
  String _paymentMethod = 'COD';
  bool _placing = false;

  final RazorpayService _razorpay = RazorpayService();

  ApiService get _api => context.read<AuthProvider>().api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadAddresses());
  }

  @override
  void dispose() {
    _razorpay.dispose();
    super.dispose();
  }

  Future<void> _loadAddresses() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final addresses = await _api.fetchAddresses();
      if (!mounted) return;
      setState(() {
        _addresses = addresses;
        _selected = _pickSelected(addresses);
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

  Address? _pickSelected(List<Address> addresses) {
    for (final address in addresses) {
      if (address.isDefault) return address;
    }
    return addresses.isEmpty ? null : addresses.first;
  }

  /// Falls back to an available method when the chosen one is disabled.
  String _effectiveMethod(AppSettings? settings) {
    final codEnabled = settings?.codEnabled ?? true;
    final razorpayEnabled = settings?.razorpayEnabled ?? false;
    if (_paymentMethod == 'COD' && !codEnabled && razorpayEnabled) {
      return 'RAZORPAY';
    }
    return _paymentMethod;
  }

  Future<void> _openAddressForm() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => AddressFormSheet(
        onSaved: (address) => setState(() {
          _addresses = [..._addresses, address];
          _selected = address;
        }),
      ),
    );
  }

  Future<void> _deleteAddress(Address address) async {
    final confirmed = await confirmDialog(
      context,
      title: 'Delete address?',
      message: "Delete ${address.fullName}'s address (${address.city})?",
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (!confirmed) return;
    try {
      await _api.deleteAddress(address.id);
      if (!mounted) return;
      setState(() {
        _addresses =
            _addresses.where((item) => item.id != address.id).toList();
        if (_selected?.id == address.id) _selected = _pickSelected(_addresses);
      });
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  Future<void> _placeOrder() async {
    final address = _selected;
    if (address == null || _placing) return;
    final method =
        _effectiveMethod(context.read<SettingsProvider>().settings);
    final cart = context.read<CartProvider>();
    setState(() => _placing = true);
    try {
      final result = await _api.placeOrder(
        addressId: address.id,
        paymentMethod: method,
        couponCode: cart.couponCode,
      );
      if (!mounted) return;
      if (method == 'RAZORPAY') {
        await _handleRazorpayPayment(result);
      } else {
        await cart.refreshAfterOrder();
        if (!mounted) return;
        await showOrderSuccessDialog(context, result: result, method: method);
        if (!mounted) return;
        _goToOrders();
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _placing = false);
        showSnack(context, e.message);
      }
    }
  }

  /// Native Razorpay flow: open the gateway with the session returned by
  /// POST /api/orders, verify the result server-side, then wrap up.
  Future<void> _handleRazorpayPayment(PlaceOrderResult result) async {
    final cart = context.read<CartProvider>();
    final user = context.read<AuthProvider>().user;
    final settings = context.read<SettingsProvider>().settings;
    final order = result.order;
    final info = result.razorpay;

    if (info == null) {
      // Gateway disabled or placeholder keys: the order exists but payment
      // cannot start. Keep it, explain, and suggest Cash on Delivery.
      await cart.refreshAfterOrder();
      if (!mounted) return;
      setState(() {
        _placing = false;
        _paymentMethod = 'COD';
      });
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          icon: Icon(Icons.error_outline,
              color: Theme.of(dialogContext).colorScheme.error, size: 48),
          title: const Text('Online payment unavailable'),
          content: Text(
            'Your order #${order.orderNumber} has been saved, but online '
            'payment could not be started right now. You can cancel it from '
            'My Orders and place it again with Cash on Delivery.',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('View my orders'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      _goToOrders();
      return;
    }

    final outcome = await _razorpay.openCheckout(
      keyId: info.keyId,
      orderId: info.orderId,
      amount: info.amount,
      description: 'Order #${order.orderNumber}',
      themeColor: _themeColor(settings),
      storeName: settings?.siteName ?? 'Shoperic',
      customerName: user?.name ?? '',
      customerEmail: user?.email ?? '',
      customerPhone: user?.phone ?? '',
    );
    if (!mounted) return;

    if (outcome.status == RazorpayStatus.success) {
      final paymentId = outcome.paymentId ?? '';
      final signature = outcome.signature ?? '';
      final gatewayOrderId = outcome.orderId ?? info.orderId;
      try {
        await _api.verifyRazorpayPayment(
          razorpayOrderId: gatewayOrderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
        );
      } on ApiException catch (e) {
        // The payment went through but verification failed: the order stays
        // PENDING and store staff can reconcile it. Never re-charge.
        await cart.refreshAfterOrder();
        if (!mounted) return;
        showSnack(
          context,
          'Payment received, but confirmation failed (${e.message}). Your '
          'order is saved — we will confirm it shortly.',
        );
        _goToOrders();
        return;
      }
      await cart.refreshAfterOrder();
      if (!mounted) return;
      await showOrderSuccessDialog(context, result: result, method: 'RAZORPAY');
      if (!mounted) return;
      _goToOrders();
    } else {
      // Failure or abort: the order stays in its created (PLACED / PENDING)
      // state and nothing was charged.
      await cart.refreshAfterOrder();
      if (!mounted) return;
      setState(() => _placing = false);
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          icon: Icon(Icons.info_outline,
              color: Colors.amber.shade800, size: 48),
          title: const Text('Payment not completed'),
          content: Text(
            outcome.message != null && outcome.message!.isNotEmpty
                ? 'Order #${order.orderNumber} is saved with payment pending '
                    '(${outcome.message}). You have not been charged — cancel '
                    'it from My Orders and place it again with Cash on '
                    'Delivery, or contact support to complete this order.'
                : 'Order #${order.orderNumber} is saved with payment pending. '
                    'You have not been charged — cancel it from My Orders and '
                    'place it again with Cash on Delivery, or contact support '
                    'to complete this order.',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('View my orders'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      _goToOrders();
    }
  }

  void _goToOrders() {
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const OrdersPage()),
    );
  }

  /// Brand color for the Razorpay checkout sheet (hex like "#EA580C").
  String _themeColor(AppSettings? settings) {
    final hex = settings?.primaryColor?.replaceFirst('#', '').trim() ?? '';
    return hex.length == 6 ? '#$hex' : '#EA580C';
  }

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<SettingsProvider>().settings;
    final method = _effectiveMethod(settings);
    final cartEmpty = context.watch<CartProvider>().isEmpty;
    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? EmptyState(
                  icon: Icons.cloud_off,
                  title: 'Could not load checkout',
                  message: _error,
                  actionLabel: 'Retry',
                  onAction: _loadAddresses,
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                  children: [
                    CheckoutAddressSection(
                      addresses: _addresses,
                      selected: _selected,
                      onSelected: (address) =>
                          setState(() => _selected = address),
                      onAddPressed: _openAddressForm,
                      onDeletePressed: _deleteAddress,
                    ),
                    const SizedBox(height: 12),
                    PaymentOptions(
                      settings: settings,
                      method: method,
                      onChanged: (value) => setState(() => _paymentMethod = value),
                    ),
                    const SizedBox(height: 12),
                    OrderSummaryCard(settings: settings),
                    const SizedBox(height: 96),
                  ],
                ),
      bottomNavigationBar: (_loading || _error != null)
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: _placing
                    ? const Center(child: CircularProgressIndicator())
                    : FilledButton.icon(
                        onPressed: (_selected == null || cartEmpty)
                            ? null
                            : _placeOrder,
                        icon: const Icon(Icons.receipt_long_outlined),
                        label: Text(
                          _selected == null
                              ? 'Select a delivery address'
                              : method == 'RAZORPAY'
                                  ? 'Pay securely with Razorpay'
                                  : 'Place Order',
                        ),
                      ),
              ),
            ),
    );
  }
}
