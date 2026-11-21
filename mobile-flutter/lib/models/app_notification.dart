/// One in-app notification (from /api/notifications).
class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    this.link,
    required this.read,
    required this.createdAt,
  });

  final String id;
  final String type; // ORDER | RETURN | STOCK | SYSTEM
  final String title;
  final String body;
  final String? link; // in-app route, e.g. "/orders" or "/product/<slug>"
  final bool read;
  final DateTime createdAt;

  AppNotification copyWith({bool? read}) => AppNotification(
        id: id,
        type: type,
        title: title,
        body: body,
        link: link,
        read: read ?? this.read,
        createdAt: createdAt,
      );

  factory AppNotification.fromJson(Map<String, dynamic> json) =>
      AppNotification(
        id: json['id']?.toString() ?? '',
        type: json['type'] as String? ?? 'SYSTEM',
        title: json['title'] as String? ?? '',
        body: json['body'] as String? ?? '',
        link: (json['link'] as String?)?.isNotEmpty == true
            ? json['link'] as String?
            : null,
        read: json['read'] == true,
        createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ??
            DateTime.now(),
      );
}

/// Response of GET /api/notifications: the latest notifications plus the
/// total number of unread ones (for the header bell badge).
class NotificationsResult {
  const NotificationsResult({
    required this.notifications,
    required this.unread,
  });

  final List<AppNotification> notifications;
  final int unread;
}
