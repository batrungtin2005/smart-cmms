import 'package:smart_cmms_mobile/features/assets/domain/asset_details.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_identifier.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_repository.dart';
import 'package:smart_cmms_mobile/features/assets/domain/asset_history.dart';

const assetId = '11111111-2222-4333-8444-555555555555';
const qrPayload =
    '{"app":"SMART_CMMS","assetCode":"AST-001","assetId":"$assetId","name":"Tên trên tem","v":"1.0"}';
final demoAsset = AssetDetails(
  id: assetId,
  code: 'AST-001',
  name: 'Máy bơm thử nghiệm',
  category: 'Thủy lực',
  status: 'OPERATIONAL',
  criticality: 'HIGH',
  operatingHours: 1250.5,
  manufacturer: 'Zentech',
  model: 'PUMP-01',
  location: 'Dây chuyền 1',
  factoryArea: 'Xưởng thử nghiệm',
  specifications: const {'Công suất': '7,5 kW'},
  recentHistory: [
    MaintenanceEntry(
        title: 'Kiểm tra bơm',
        eventType: 'INSPECTION',
        createdAt: DateTime.utc(2026, 1, 20),
        performedBy: 'Kỹ thuật viên thử nghiệm')
  ],
);

Map<String, Object?> inspectionJson() => {
      'success': true,
      'asset': {
        'id': assetId,
        'assetCode': 'AST-001',
        'name': demoAsset.name,
        'category': 'Thủy lực',
        'status': 'OPERATIONAL',
        'criticality': 'HIGH',
        'operatingHours': '1250.50',
        'manufacturer': 'Zentech',
        'model': 'PUMP-01',
        'serialNumber': null,
        'installDate': '2026-01-01',
        'location': {'name': 'Dây chuyền 1', 'factoryArea': 'Xưởng thử nghiệm'},
        'specifications': {'Công suất': '7,5 kW'},
      },
      'recentMaintenanceHistory': [
        {
          'title': 'Kiểm tra bơm',
          'eventType': 'INSPECTION',
          'createdAt': '2026-01-20T10:00:00.000Z',
          'actionTaken': 'Vệ sinh lọc',
          'performedBy': {
            'fullName': 'Kỹ thuật viên thử nghiệm',
            'passwordHash': 'must-not-be-used'
          },
        }
      ],
    };

class FakeAssetRepository implements AssetRepository {
  int calls = 0;
  AssetIdentifier? lastIdentifier;
  Object? error;
  Future<AssetDetails>? pending;
  int historyCalls = 0;
  final historyRefreshFlags = <bool>[];
  final historyAssetIds = <String>[];
  Future<AssetMaintenanceHistory> Function(String id, bool refresh)?
      historyHook;
  String? lastHistoryAssetId;
  Object? historyError;
  Future<AssetMaintenanceHistory>? pendingHistory;
  AssetMaintenanceHistory? historyResult;
  @override
  Future<AssetMaintenanceHistory> history(String id,
      {bool refresh = false}) async {
    historyCalls++;
    lastHistoryAssetId = id;
    historyRefreshFlags.add(refresh);
    historyAssetIds.add(id);
    if (historyHook != null) return historyHook!(id, refresh);
    if (historyError != null) throw historyError!;
    if (pendingHistory != null) return pendingHistory!;
    return historyResult ??
        AssetMaintenanceHistory(
            assetId: id,
            timeline: [
              MaintenanceEntry(
                  id: 'history-1',
                  title: 'Kiểm tra bơm',
                  eventType: 'INSPECTION',
                  createdAt: DateTime.utc(2026, 1, 20),
                  actionTaken: 'Vệ sinh lọc',
                  performedBy: 'Kỹ thuật viên thử nghiệm')
            ],
            metrics: const MaintenanceMetrics(
                totalFailures: 0, totalDowntimeHours: 0, totalRepairHours: 0),
            loadedAt: DateTime.utc(2026, 1, 20));
  }

  @override
  Future<AssetDetails> lookup(AssetIdentifier identifier) async {
    calls++;
    lastIdentifier = identifier;
    if (error != null) throw error!;
    if (pending != null) return await pending!;
    return demoAsset;
  }
}
