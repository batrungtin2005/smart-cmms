import 'asset_details.dart';
import 'asset_identifier.dart';
import 'asset_history.dart';

abstract interface class AssetRepository {
  Future<AssetDetails> lookup(AssetIdentifier identifier);
  Future<AssetMaintenanceHistory> history(String assetId,
      {bool refresh = false});
}
