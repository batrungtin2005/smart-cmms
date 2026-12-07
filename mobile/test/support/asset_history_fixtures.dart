import 'asset_fixtures.dart';

Map<String, dynamic> historyJson({int count = 8}) => {
      'success': true,
      'assetId': assetId,
      'totalEvents': count,
      'fromCache': true,
      'metricsSummary': <String, dynamic>{
        'totalFailures': count == 0 ? 0 : 1,
        'totalDowntimeHours': count == 0 ? 0 : 3.25,
        'totalRepairHours': count == 0 ? 0 : 2.5,
        'mttrHours': count == 0 ? null : 2.5
      },
      'historyTimeline': List.generate(
          count,
          (i) => {
                'id': 'history-$i',
                'assetId': assetId,
                'title': 'Bảo trì lần ${i + 1}',
                'eventType': 'CORRECTIVE_REPAIR',
                'createdAt': DateTime.utc(2026, 12, 1, i).toIso8601String(),
                'description': 'Kiểm tra máy',
                'failureCause': 'Vòng bi mòn',
                'actionTaken': 'Đã thay vòng bi',
                'performedBy': {
                  'fullName': 'Kỹ thuật viên bảo trì',
                  'passwordHash': 'must-not-cache-secret'
                },
                'workOrder': {
                  'workOrderCode': 'WO-HISTORY-$i',
                  'privateField': 'must-not-cache-secret'
                },
                'breakdownTime': '2026-11-30T01:00:00Z',
                'repairStartTime': '2026-11-30T01:45:00Z',
                'repairEndTime': '2026-11-30T04:15:00Z',
                'actualRepairTimeHours': '2.50',
                'downtimeHours': '3.25',
                'partsReplaced': [
                  {
                    'partCode': 'PART-001',
                    'partName': 'Vòng bi',
                    'quantity': 2,
                    'unitPrice': 1000
                  }
                ],
              }),
    };
