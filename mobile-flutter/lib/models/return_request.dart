import 'package:flutter/material.dart';

/// Human labels for the return reasons accepted by POST /api/returns.
const Map<String, String> returnReasonLabels = {
  'DAMAGED': 'Arrived damaged or defective',
  'WRONG_ITEM': 'Wrong item delivered',
  'NOT_AS_DESCRIBED': 'Not as described',
  'SIZE_ISSUE': 'Size or fit issue',
  'QUALITY_ISSUE': 'Quality issue',
  'CHANGED_MIND': 'Changed my mind',
  'OTHER': 'Other reason',
};

/// A single line of a return request: how many units of one order item are
/// being returned and how much will be refunded for it (paise).
class ReturnItemLine {
  const ReturnItemLine({
    required this.id,
    required this.orderItemId,
    required this.quantity,
    required this.amount,
    required this.name,
    this.image,
    required this.unitPrice,
    required this.orderedQuantity,
  });

  final String id;
  final String orderItemId;
  final int quantity;
  final int amount; // paise refunded for this line (price * quantity)

  // Flattened from the embedded orderItem snapshot.
  final String name;
  final String? image;
  final int unitPrice; // paise
  final int orderedQuantity;

  factory ReturnItemLine.fromJson(Map<String, dynamic> json) {
    final orderItem = json['orderItem'] is Map
        ? (json['orderItem'] as Map).cast<String, dynamic>()
        : const <String, dynamic>{};
    return ReturnItemLine(
      id: json['id']?.toString() ?? '',
      orderItemId: json['orderItemId']?.toString() ?? '',
      quantity: _toInt(json['quantity']),
      amount: _toInt(json['amount']),
      name: orderItem['name'] as String? ?? '',
      image: orderItem['image'] as String?,
      unitPrice: _toInt(orderItem['price']),
      orderedQuantity: _toInt(orderItem['quantity']),
    );
  }
}

/// One audit-trail entry of a return request (status changes).
class ReturnEvent {
  const ReturnEvent({
    required this.id,
    required this.status,
    this.note,
    this.createdBy,
    required this.createdAt,
  });

  final String id;
  final String status;
  final String? note;
  final String? createdBy;
  final DateTime createdAt;

  factory ReturnEvent.fromJson(Map<String, dynamic> json) => ReturnEvent(
        id: json['id']?.toString() ?? '',
        status: json['status'] as String? ?? '',
        note: (json['note'] as String?)?.isNotEmpty == true
            ? json['note'] as String?
            : null,
        createdBy: json['createdBy'] as String?,
        createdAt:
            DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
                DateTime.now(),
      );
}

/// A customer return request (from /api/returns). All money fields are paise.
class ReturnRequest {
  const ReturnRequest({
    required this.id,
    required this.orderId,
    required this.orderNumber,
    required this.status,
    required this.reason,
    this.comment,
    required this.refundMode,
    required this.refundAmount,
    this.adminNote,
    this.pickupDate,
    this.refundedAt,
    required this.createdAt,
    required this.items,
    required this.events,
  });

  final String id;
  final String orderId;
  final String orderNumber; // from the embedded order { id, orderNumber }
  final String status; // REQUESTED | APPROVED | REJECTED | PICKUP_SCHEDULED | PICKED_UP | REFUND_INITIATED | REFUNDED | CANCELLED
  final String reason; // one of returnReasonLabels
  final String? comment;
  final String refundMode; // ORIGINAL | BANK_TRANSFER | UPI
  final int refundAmount; // paise
  final String? adminNote;
  final DateTime? pickupDate;
  final DateTime? refundedAt;
  final DateTime createdAt;
  final List<ReturnItemLine> items;
  final List<ReturnEvent> events;

  /// Customers may cancel their request while it is still REQUESTED.
  bool get canCancel => status == 'REQUESTED';

  /// Human-readable reason, e.g. "Arrived damaged or defective".
  String get reasonLabel => returnReasonLabels[reason] ?? reason;

  factory ReturnRequest.fromJson(Map<String, dynamic> json) => ReturnRequest(
        id: json['id']?.toString() ?? '',
        orderId: json['orderId']?.toString() ?? '',
        orderNumber: json['order'] is Map
            ? ((json['order'] as Map)['orderNumber']?.toString() ?? '')
            : '',
        status: json['status'] as String? ?? 'REQUESTED',
        reason: json['reason'] as String? ?? 'OTHER',
        comment: (json['comment'] as String?)?.isNotEmpty == true
            ? json['comment'] as String?
            : null,
        refundMode: json['refundMode'] as String? ?? 'ORIGINAL',
        refundAmount: _toInt(json['refundAmount']),
        adminNote: (json['adminNote'] as String?)?.isNotEmpty == true
            ? json['adminNote'] as String?
            : null,
        pickupDate: DateTime.tryParse(json['pickupDate']?.toString() ?? ''),
        refundedAt: DateTime.tryParse(json['refundedAt']?.toString() ?? ''),
        createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
            DateTime.now(),
        items: (json['items'] as List?)
                ?.whereType<Map>()
                .map((e) => ReturnItemLine.fromJson(e.cast<String, dynamic>()))
                .toList() ??
            const [],
        events: (json['events'] as List?)
                ?.whereType<Map>()
                .map((e) => ReturnEvent.fromJson(e.cast<String, dynamic>()))
                .toList() ??
            const [],
      );
}

/// Color coding for return status chips.
Color returnStatusColor(String status) {
  switch (status) {
    case 'REQUESTED':
      return Colors.blue;
    case 'APPROVED':
      return Colors.deepPurple;
    case 'PICKUP_SCHEDULED':
      return Colors.amber.shade800;
    case 'PICKED_UP':
      return Colors.indigo;
    case 'REFUND_INITIATED':
      return Colors.teal;
    case 'REFUNDED':
      return Colors.green;
    case 'REJECTED':
      return Colors.red;
    case 'CANCELLED':
      return Colors.blueGrey;
    default:
      return Colors.blueGrey;
  }
}

int _toInt(dynamic value) =>
    value is num ? value.toInt() : int.tryParse('$value') ?? 0;
