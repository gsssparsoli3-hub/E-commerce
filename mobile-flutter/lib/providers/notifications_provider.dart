import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../models/app_notification.dart';
import '../services/api_service.dart';

/// Notification center state: the latest notifications, the unread count
/// (for the header bell badge) and lightweight polling.
///
/// [startPolling] is called by the home shell once the user is signed in —
/// it fetches immediately, then re-fetches every 45 seconds and whenever the
/// app comes back to the foreground. All polling failures are silent so a
/// flaky connection never surfaces random errors; the notifications screen
/// shows errors only for explicit user refreshes.
class NotificationsProvider extends ChangeNotifier
    with WidgetsBindingObserver {
  NotificationsProvider(this._api);

  final ApiService _api;

  static const Duration _pollInterval = Duration(seconds: 45);

  Timer? _timer;
  bool _polling = false;
  bool _disposed = false;
  bool _fetching = false;

  List<AppNotification> _items = [];
  int _unread = 0;
  bool _loading = false;
  String? _error;

  List<AppNotification> get items => _items;
  int get unread => _unread;
  bool get loading => _loading;
  String? get error => _error;

  /// Starts polling (immediate fetch + every 45s + on app resume).
  /// Safe to call repeatedly; a second call is a no-op.
  void startPolling() {
    if (_polling || _disposed) return;
    _polling = true;
    WidgetsBinding.instance.addObserver(this);
    unawaited(refresh(silent: true));
    _timer = Timer.periodic(_pollInterval, (_) => refresh(silent: true));
  }

  /// Stops polling and detaches the lifecycle observer. Removing an observer
  /// that was never added is a no-op, so this is always safe to call.
  void stopPolling() {
    _polling = false;
    _timer?.cancel();
    _timer = null;
    WidgetsBinding.instance.removeObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _polling) {
      unawaited(refresh(silent: true));
    }
  }

  /// Fetches notifications + unread count. [silent] (polling) swallows
  /// errors; user-triggered refreshes surface them.
  Future<void> refresh({bool silent = false}) async {
    // Skip overlapping polls (e.g. timer firing during a slow request).
    if (_fetching) return;
    _fetching = true;
    if (!silent) {
      _loading = true;
      _safeNotify();
    }
    try {
      final result = await _api.fetchNotifications();
      if (_disposed) return;
      _items = result.notifications;
      _unread = result.unread;
      _error = null;
    } on ApiException catch (e) {
      if (_disposed) return;
      if (!silent) _error = e.message;
    } catch (_) {
      if (_disposed) return;
      if (!silent) _error = 'Could not load notifications.';
    } finally {
      _fetching = false;
      if (!_disposed) {
        _loading = false;
        _safeNotify();
      }
    }
  }

  /// Marks a single notification as read (no-op for already-read rows).
  Future<void> markRead(AppNotification notification) async {
    if (notification.read) return;
    try {
      final unread = await _api.markNotificationRead(notification.id);
      if (_disposed) return;
      _unread = unread;
      for (var i = 0; i < _items.length; i++) {
        if (_items[i].id == notification.id) {
          _items[i] = _items[i].copyWith(read: true);
        }
      }
      _safeNotify();
    } on ApiException {
      // Best effort — the next poll re-syncs the true state.
    }
  }

  /// Marks every notification as read. Throws [ApiException] up to the UI.
  Future<void> markAllRead() async {
    final unread = await _api.markAllNotificationsRead();
    if (_disposed) return;
    _unread = unread;
    _items = [for (final item in _items) item.copyWith(read: true)];
    _safeNotify();
  }

  /// Clears local state (called on logout).
  void reset() {
    _items = [];
    _unread = 0;
    _error = null;
    _loading = false;
    stopPolling();
    _safeNotify();
  }

  void _safeNotify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    stopPolling();
    super.dispose();
  }
}
