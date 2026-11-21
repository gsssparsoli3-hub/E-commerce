import 'package:flutter/material.dart';

import 'address.dart';

/// One audit-trail entry of an order (from the `events` list of /api/orders).
class OrderEvent {
  const OrderEvent({
    required this.id,
    required this.type,
    this.value,
    this.note,
    this.createdBy,
    required this.createdAt,
  });

  final String id;
  final String type; // STATUS | PAYMENT | TRACKING | NOTE
  final String? value; // new value, e.g. SHIPPED / PAID / tracking number
  final String? note; // human-readable detail
  final String? createdBy; // admin email or "system" / "customer"
  final DateTime createdAt;

  factory OrderEvent.fromJson(Map<String, dynamic> json) => OrderEvent(
        id: json['id']?.toString() ?? '',
        type: json['type'] as String? ?? '',
        value: (json['value'] as String?)?.isNotEmpty == true
            ? json['value'] as String?
            : null,
        note: (json['note'] as String?)?.isNotEmpty == true
            ? json['note'] as String?
            : null,
        createdBy: json['createdBy'] as String?,
        createdAt:
            DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
                DateTime.now(),
      );
}

/// A snapshot of an ordered product (name/image/price frozen at order time).
class OrderItem {
  const OrderItem({
    required this.id,
    required this.name,
    this.image,
    this.variantLabel,
    required this.price,
    required this.quantity,
    this.productId,
  });

  final String id; // order item id (used to pick items for a return)
  final String name;
  final String? image;
  final String? variantLabel; // e.g. "128 GB"; null for simple products
  final int price; // paise (includes the variant price delta)
  final int quantity;
  final String? productId;

  int get lineTotal => price * quantity;

  factory OrderItem.fromJson(Map<String, dynamic> json) => OrderItem(
        id: json['id']?.toString() ?? '',
        name: json['name'] as String? ?? '',
        image: json['image'] as String?,
        variantLabel: (json['variantLabel'] as String?)?.isNotEmpty == true
            ? json['variantLabel'] as String?
            : null,
        price: _toInt(json['price']),
        quantity: _toInt(json['quantity']),
        productId: json['productId']?.toString(),
      );
}

/// A customer order (from /api/orders). All money fields are paise.
class Order {
  const Order({
    required this.id,
    required this.orderNumber,
    required this.subtotal,
    required this.discount,
    required this.shipping,
    required this.total,
    this.couponCode,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.status,
    required this.createdAt,
    required this.items,
    this.address,
    this.courierName,
    this.trackingNumber,
    this.trackingUrl,
    this.deliveredAt,
    this.events = const [],
  });

  final String id;
  final String orderNumber;
  final int subtotal;
  final int discount;
  final int shipping;
  final int total;
  final String? couponCode;
  final String paymentMethod;
  final String paymentStatus;
  final String status; // PLACED | CONFIRMED | SHIPPED | DELIVERED | CANCELLED
  final DateTime createdAt;
  final List<OrderItem> items;
  final Address? address;

  // Shipping & tracking (set when the store marks the order SHIPPED).
  final String? courierName; // e.g. Delhivery, BlueDart, DTDC
  final String? trackingNumber; // AWB / consignment number
  final String? trackingUrl; // direct courier tracking link
  final DateTime? deliveredAt;

  /// Audit trail (status / payment / tracking changes), oldest first.
  final List<OrderEvent> events;

  /// Customers may only cancel orders that have not shipped yet.
  bool get canCancel => status == 'PLACED' || status == 'CONFIRMED';

  /// Customers may request a return within [returnWindowDays] of delivery.
  static const int returnWindowDays = 7;

  /// True while the 7-day return window after delivery is still open.
  bool get returnWindowOpen {
    final delivered = deliveredAt;
    if (delivered == null) return false;
    final windowEnd = delivered.add(const Duration(days: returnWindowDays));
    return windowEnd.isAfter(DateTime.now());
  }

  /// True when the customer may request a return for this order.
  bool get canReturn => status == 'DELIVERED' && returnWindowOpen;

  factory Order.fromJson(Map<String, dynamic> json) => Order(
        id: json['id']?.toString() ?? '',
        orderNumber: json['orderNumber'] as String? ?? '',
        subtotal: _toInt(json['subtotal']),
        discount: _toInt(json['discount']),
        shipping: _toInt(json['shipping']),
        total: _toInt(json['total']),
        couponCode: json['couponCode'] as String?,
        paymentMethod: json['paymentMethod'] as String? ?? 'COD',
        paymentStatus: json['paymentStatus'] as String? ?? '',
        status: json['status'] as String? ?? 'PLACED',
        createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
            DateTime.now(),
        items: (json['items'] as List?)
                ?.whereType<Map>()
                .map((e) => OrderItem.fromJson(e.cast<String, dynamic>()))
                .toList() ??
            const [],
        address: json['address'] is Map
            ? Address.fromJson((json['address'] as Map).cast<String, dynamic>())
            : null,
        courierName: (json['courierName'] as String?)?.isNotEmpty == true
            ? json['courierName'] as String?
            : null,
        trackingNumber: (json['trackingNumber'] as String?)?.isNotEmpty == true
            ? json['trackingNumber'] as String?
            : null,
        trackingUrl: (json['trackingUrl'] as String?)?.isNotEmpty == true
            ? json['trackingUrl'] as String?
            : null,
        deliveredAt: DateTime.tryParse(json['deliveredAt']?.toString() ?? ''),
        events: (json['events'] as List?)
                ?.whereType<Map>()
                .map((e) => OrderEvent.fromJson(e.cast<String, dynamic>()))
                .toList() ??
            const [],
      );
}

/// Color coding for order status chips.
Color orderStatusColor(String status) {
  switch (status) {
    case 'PLACED':
      return Colors.blue;
    case 'CONFIRMED':
      return Colors.deepPurple;
    case 'SHIPPED':
      return Colors.amber.shade800;
    case 'DELIVERED':
      return Colors.green;
    case 'CANCELLED':
      return Colors.red;
    default:
      return Colors.blueGrey;
  }
}

int _toInt(dynamic value) =>
    value is num ? value.toInt() : int.tryParse('$value') ?? 0;
