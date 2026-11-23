import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../screens/auth_page.dart';
import '../services/api_service.dart';
import '../utils.dart';

/// Back-in-stock alert card for an out-of-stock product ("Notify me when
/// available"). Auth-gated: signed-out customers are invited to sign in.
/// The subscription is product-level, so it also covers products whose
/// variants are all sold out.
class StockAlertSection extends StatefulWidget {
  const StockAlertSection({super.key, required this.slugOrId});

  /// The product slug (or id) — both are accepted by the API.
  final String slugOrId;

  @override
  State<StockAlertSection> createState() => _StockAlertSectionState();
}

class _StockAlertSectionState extends State<StockAlertSection> {
  bool _subscribed = false;
  bool _checking = true;
  bool _busy = false;

  ApiService get _api => context.read<AuthProvider>().api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncState());
  }

  Future<void> _syncState() async {
    final authed = context.read<AuthProvider>().isAuthed;
    if (!authed) {
      if (mounted) setState(() => _checking = false);
      return;
    }
    try {
      final subscribed = await _api.fetchStockAlertSubscribed(widget.slugOrId);
      if (!mounted) return;
      setState(() {
        _subscribed = subscribed;
        _checking = false;
      });
    } catch (_) {
      // Best effort — default to the "notify me" button.
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _toggle() async {
    if (_busy) return;
    final auth = context.read<AuthProvider>();
    if (!auth.isAuthed) {
      final signIn = await confirmDialog(
        context,
        title: 'Sign in required',
        message: 'Sign in to get an email as soon as this product is back '
            'in stock.',
        confirmLabel: 'Sign in',
      );
      if (!mounted || !signIn) return;
      Navigator.of(context)
          .push(MaterialPageRoute(builder: (_) => const AuthPage()));
      return;
    }
    setState(() => _busy = true);
    try {
      final subscribed = _subscribed
          ? await _api.unsubscribeStockAlert(widget.slugOrId)
          : await _api.subscribeStockAlert(widget.slugOrId);
      if (!mounted) return;
      setState(() => _subscribed = subscribed);
      showSnack(
        context,
        subscribed
            ? "We'll notify you when this product is back in stock"
            : 'Stock alert cancelled',
      );
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_checking) {
      return const Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
      child: Card(
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.notifications_active_outlined,
                      color: theme.colorScheme.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _subscribed
                          ? "You're subscribed to stock alerts"
                          : 'Get notified when available',
                      style: theme.textTheme.titleSmall
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                _subscribed
                    ? "We'll email you as soon as this product is restocked."
                    : "We'll send you an email the moment it's back in stock.",
                style: theme.textTheme.bodySmall
                    ?.copyWith(color: theme.hintColor),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: _subscribed
                    ? OutlinedButton.icon(
                        onPressed: _busy ? null : _toggle,
                        icon: const Icon(Icons.notifications_off_outlined),
                        label: const Text('Cancel stock alert'),
                      )
                    : FilledButton.tonalIcon(
                        onPressed: _busy ? null : _toggle,
                        icon: const Icon(Icons.notifications_active_outlined),
                        label: const Text('Notify me when available'),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
