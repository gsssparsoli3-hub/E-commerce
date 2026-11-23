import 'dart:async';

import 'package:razorpay_flutter/razorpay_flutter.dart';

/// Outcome of one native Razorpay checkout attempt.
class RazorpayOutcome {
  const RazorpayOutcome({
    required this.status,
    this.paymentId,
    this.orderId,
    this.signature,
    this.code,
    this.message,
  });

  final RazorpayStatus status;
  final String? paymentId;
  final String? orderId;
  final String? signature;
  final int? code;
  final String? message;
}

enum RazorpayStatus { success, failure, aborted }

/// Thin wrapper around `razorpay_flutter` that turns the event-based SDK into
/// a single `await`able call.
///
/// Usage: `final outcome = await service.openCheckout(...)`, then verify the
/// payment server-side on success. The service completes the pending future
/// with [RazorpayStatus.aborted] if it is disposed mid-checkout.
class RazorpayService {
  Razorpay? _razorpay;
  Completer<RazorpayOutcome>? _completer;

  /// Opens the native Razorpay checkout and completes when the customer
  /// finishes (or aborts) the payment.
  Future<RazorpayOutcome> openCheckout({
    required String keyId,
    required String orderId,
    required int amount,
    required String description,
    required String themeColor,
    String storeName = 'Shoperic',
    String customerName = '',
    String customerEmail = '',
    String customerPhone = '',
  }) {
    final pending = _completer;
    if (pending != null && !pending.isCompleted) {
      // A checkout is already in flight; report it as aborted instead of
      // stacking a second native screen.
      return Future.value(const RazorpayOutcome(
        status: RazorpayStatus.aborted,
        message: 'A payment is already in progress',
      ));
    }

    final completer = Completer<RazorpayOutcome>();
    _completer = completer;
    final razorpay = Razorpay();
    _razorpay = razorpay;
    razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS,
        (PaymentSuccessResponse response) {
      _complete(RazorpayOutcome(
        status: RazorpayStatus.success,
        paymentId: response.paymentId,
        orderId: response.orderId,
        signature: response.signature,
      ));
    });
    razorpay.on(Razorpay.EVENT_PAYMENT_ERROR,
        (PaymentFailureResponse response) {
      // Code 2 is the customer backing out of the checkout dialog.
      _complete(RazorpayOutcome(
        status:
            response.code == 2 ? RazorpayStatus.aborted : RazorpayStatus.failure,
        code: response.code,
        message: response.message,
      ));
    });
    razorpay.on(Razorpay.EVENT_EXTERNAL_WALLET,
        (ExternalWalletResponse response) {
      // External wallets still resolve through success/error events.
    });

    try {
      razorpay.open({
        'key': keyId,
        'order_id': orderId,
        'amount': amount, // paise
        'currency': 'INR',
        'name': storeName,
        'description': description,
        'prefill': {
          'name': customerName,
          'email': customerEmail,
          'contact': customerPhone,
        },
        'theme': {'color': themeColor},
      });
    } catch (_) {
      // The native checkout could not even be opened (e.g. a channel error);
      // resolve as a failure instead of leaving the caller awaiting forever.
      _complete(RazorpayOutcome(
        status: RazorpayStatus.failure,
        message: 'Could not open the payment screen. Please try again.',
      ));
    }
    return completer.future;
  }

  void _complete(RazorpayOutcome outcome) {
    _razorpay?.clear(); // removes all event listeners
    _razorpay = null;
    final completer = _completer;
    _completer = null;
    if (completer != null && !completer.isCompleted) {
      completer.complete(outcome);
    }
  }

  /// Must be called from the owning screen's dispose().
  void dispose() {
    _complete(const RazorpayOutcome(
      status: RazorpayStatus.aborted,
      message: 'Checkout closed',
    ));
  }
}
