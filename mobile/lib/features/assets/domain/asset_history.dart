import 'asset_details.dart';

class AssetMaintenanceHistory {
  const AssetMaintenanceHistory(
      {required this.assetId,
      required this.timeline,
      required this.metrics,
      required this.loadedAt,
      this.fromLocalCache = false});
  final String assetId;
  final List<MaintenanceEntry> timeline;
  final MaintenanceMetrics metrics;
  final DateTime loadedAt;
  final bool fromLocalCache;
  int get totalEvents => timeline.length;
}

class MaintenanceMetrics {
  const MaintenanceMetrics(
      {required this.totalFailures,
      required this.totalDowntimeHours,
      required this.totalRepairHours,
      this.mttrHours});
  final int totalFailures;
  final double totalDowntimeHours, totalRepairHours;
  final double? mttrHours;
}
