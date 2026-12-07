import 'package:flutter/foundation.dart';
import '../../../core/network/api_client.dart';
import '../domain/asset_history.dart';
import '../domain/asset_repository.dart';

class AssetHistoryController extends ChangeNotifier {
  AssetHistoryController(this.repository, this.assetId);
  final AssetRepository repository;
  final String assetId;
  AssetMaintenanceHistory? history;
  String? error;
  bool loading = false, sessionExpired = false, _disposed = false;

  Future<void> load({bool refresh = false}) async {
    if (_disposed || loading) return;
    loading = true;
    error = null;
    sessionExpired = false;
    notifyListeners();
    try {
      final result = await repository.history(assetId, refresh: refresh);
      if (!_disposed) history = result;
    } on ApiException catch (e) {
      if (!_disposed) {
        error = e.message;
        sessionExpired = e.statusCode == 401;
        if ([401, 403, 404].contains(e.statusCode)) history = null;
      }
    } catch (_) {
      if (!_disposed) error = 'Không thể tải lịch sử bảo trì. Hãy thử lại.';
    } finally {
      loading = false;
      if (!_disposed) notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
