import '../../../core/network/api_client.dart';
import '../domain/asset_details.dart';
import '../domain/asset_history.dart';

Never _invalid() => throw const ApiException(
    'Thông tin lịch sử bảo trì từ máy chủ không hợp lệ.');
Map<String, dynamic> _map(Object? value) {
  if (value is! Map<String, dynamic>) _invalid();
  return value;
}

String? _text(Object? value, {bool required = false}) {
  if (value == null && !required) return null;
  if (value is! String || required && value.trim().isEmpty) _invalid();
  return value.trim().isEmpty ? null : value;
}

double _number(Object? value) {
  final result = value is num
      ? value.toDouble()
      : value is String
          ? double.tryParse(value)
          : null;
  if (result == null || !result.isFinite || result < 0) _invalid();
  return result;
}

DateTime? _date(Object? value, {bool required = false}) {
  if (value == null && !required) return null;
  if (value is! String) _invalid();
  final date = DateTime.tryParse(value);
  if (date == null) _invalid();
  return date;
}

/// Accept the full history contract, not the five-entry inspection preview.
AssetMaintenanceHistory decodeAssetHistory(Object? raw, String assetId,
    {DateTime? loadedAt, bool fromLocalCache = false}) {
  final data = _map(raw);
  if (data['success'] != true ||
      data['assetId'] is! String ||
      (data['assetId'] as String).toLowerCase() != assetId.toLowerCase() ||
      data['historyTimeline'] is! List ||
      data['totalEvents'] is! int) {
    _invalid();
  }
  final items = data['historyTimeline'] as List;
  if (data['totalEvents'] != items.length) _invalid();
  final summary = _map(data['metricsSummary']);
  final failures = summary['totalFailures'];
  if (failures is! int || failures < 0 || failures > items.length) _invalid();
  final ids = <String>{};
  final timeline = items.map((raw) {
    final entry = _map(raw);
    final id = _text(entry['id'], required: true)!;
    if (!ids.add(id) ||
        entry['assetId'] is! String ||
        (entry['assetId'] as String).toLowerCase() != assetId.toLowerCase()) {
      _invalid();
    }
    final person =
        entry['performedBy'] == null ? null : _map(entry['performedBy']);
    final work = entry['workOrder'] == null ? null : _map(entry['workOrder']);
    final parts = entry['partsReplaced'] ?? const [];
    if (parts is! List) _invalid();
    return MaintenanceEntry(
        id: id,
        title: _text(entry['title'], required: true)!,
        eventType: _text(entry['eventType'], required: true)!,
        createdAt: _date(entry['createdAt'], required: true)!,
        description: _text(entry['description']),
        failureCause: _text(entry['failureCause']),
        actionTaken: _text(entry['actionTaken']),
        performedBy: _text(person?['fullName']),
        workOrderCode: _text(work?['workOrderCode']),
        breakdownTime: _date(entry['breakdownTime']),
        repairStartTime: _date(entry['repairStartTime']),
        repairEndTime: _date(entry['repairEndTime']),
        actualRepairTimeHours: entry['actualRepairTimeHours'] == null
            ? null
            : _number(entry['actualRepairTimeHours']),
        downtimeHours: entry['downtimeHours'] == null
            ? null
            : _number(entry['downtimeHours']),
        partsReplaced: List.unmodifiable(parts.map((raw) {
          final part = _map(raw);
          final quantity = _number(part['quantity']);
          if (quantity <= 0) _invalid();
          return MaintenancePart(
              code: _text(part['partCode'], required: true)!,
              name: _text(part['partName'], required: true)!,
              quantity: quantity);
        })));
  }).toList()
    ..sort((a, b) {
      final date = b.createdAt.compareTo(a.createdAt);
      return date == 0 ? a.id!.compareTo(b.id!) : date;
    });
  return AssetMaintenanceHistory(
      assetId: assetId,
      timeline: List.unmodifiable(timeline),
      metrics: MaintenanceMetrics(
          totalFailures: failures,
          totalDowntimeHours: _number(summary['totalDowntimeHours']),
          totalRepairHours: _number(summary['totalRepairHours']),
          mttrHours: summary['mttrHours'] == null
              ? null
              : _number(summary['mttrHours'])),
      loadedAt: loadedAt ?? DateTime.now().toUtc(),
      fromLocalCache: fromLocalCache);
}

/// Store only fields shown by the app, never raw user/work-order relations.
Map<String, Object?> encodeAssetHistory(AssetMaintenanceHistory h) => {
      'success': true,
      'assetId': h.assetId,
      'totalEvents': h.totalEvents,
      'metricsSummary': {
        'totalFailures': h.metrics.totalFailures,
        'totalDowntimeHours': h.metrics.totalDowntimeHours,
        'totalRepairHours': h.metrics.totalRepairHours,
        'mttrHours': h.metrics.mttrHours
      },
      'historyTimeline': h.timeline
          .map((e) => {
                'id': e.id,
                'assetId': h.assetId,
                'title': e.title,
                'eventType': e.eventType,
                'createdAt': e.createdAt.toUtc().toIso8601String(),
                'description': e.description,
                'failureCause': e.failureCause,
                'actionTaken': e.actionTaken,
                'performedBy':
                    e.performedBy == null ? null : {'fullName': e.performedBy},
                'workOrder': e.workOrderCode == null
                    ? null
                    : {'workOrderCode': e.workOrderCode},
                'breakdownTime': e.breakdownTime?.toUtc().toIso8601String(),
                'repairStartTime': e.repairStartTime?.toUtc().toIso8601String(),
                'repairEndTime': e.repairEndTime?.toUtc().toIso8601String(),
                'actualRepairTimeHours': e.actualRepairTimeHours,
                'downtimeHours': e.downtimeHours,
                'partsReplaced': e.partsReplaced
                    .map((p) => {
                          'partCode': p.code,
                          'partName': p.name,
                          'quantity': p.quantity
                        })
                    .toList(),
              })
          .toList(),
    };
