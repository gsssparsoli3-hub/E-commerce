import 'package:flutter/material.dart';

import '../models/return_request.dart' show returnStatusColor;

/// Small color-coded chip for a return request status
/// (REQUESTED/APPROVED/PICKUP_SCHEDULED/.../CANCELLED).
class ReturnStatusChip extends StatelessWidget {
  const ReturnStatusChip({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final color = returnStatusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        status,
        style: TextStyle(
          color: color,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.4,
        ),
      ),
    );
  }
}
