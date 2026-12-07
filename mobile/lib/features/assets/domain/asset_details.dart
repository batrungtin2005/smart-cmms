class AssetDetails {
  const AssetDetails({
    required this.id,
    required this.code,
    required this.name,
    required this.category,
    required this.status,
    required this.criticality,
    required this.operatingHours,
    this.manufacturer,
    this.model,
    this.serialNumber,
    this.location,
    this.factoryArea,
    this.installDate,
    this.specifications = const {},
    this.recentHistory = const [],
    this.cachedAt,
  });

  final String id;
  final String code;
  final String name;
  final String category;
  final String status;
  final String criticality;
  final double operatingHours;
  final String? manufacturer;
  final String? model;
  final String? serialNumber;
  final String? location;
  final String? factoryArea;
  final DateTime? installDate;
  final Map<String, Object?> specifications;
  final List<MaintenanceEntry> recentHistory;
  final DateTime? cachedAt;
}

class MaintenanceEntry {
  const MaintenanceEntry(
      {required this.title,
      required this.eventType,
      required this.createdAt,
      this.id,
      this.description,
      this.failureCause,
      this.workOrderCode,
      this.breakdownTime,
      this.repairStartTime,
      this.repairEndTime,
      this.actualRepairTimeHours,
      this.downtimeHours,
      this.partsReplaced = const [],
      this.actionTaken,
      this.performedBy});

  final String title;
  final String eventType;
  final DateTime createdAt;
  final String? actionTaken;
  final String? performedBy;
  final String? id, description, failureCause, workOrderCode;
  final DateTime? breakdownTime, repairStartTime, repairEndTime;
  final double? actualRepairTimeHours, downtimeHours;
  final List<MaintenancePart> partsReplaced;
}

class MaintenancePart {
  const MaintenancePart(
      {required this.code, required this.name, required this.quantity});
  final String code, name;
  final double quantity;
}
