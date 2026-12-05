import '../../../core/network/api_client.dart';
import '../../auth/data/token_store.dart';

abstract interface class SyncGateway {
  Future<Map<String, dynamic>> send(Map<String, dynamic> envelope);
}

class ApiSyncGateway implements SyncGateway {
  const ApiSyncGateway({required this.api, required this.tokens});
  final ApiClient api;
  final TokenStore tokens;

  @override
  Future<Map<String, dynamic>> send(Map<String, dynamic> envelope) async {
    final token = await tokens.read();
    if (token == null || token.isEmpty) {
      throw const ApiException('Cần đăng nhập lại để đồng bộ.',
          statusCode: 401);
    }
    final data = await api.post(
        'sync/batch',
        {
          'operations': [envelope]
        },
        token: token);
    if (data is! Map<String, dynamic> ||
        data['results'] is! List ||
        (data['results'] as List).length != 1) {
      throw const ApiException(
          'Phản hồi đồng bộ chưa hợp lệ. Giữ nguyên mã thao tác để thử lại.');
    }
    final result = (data['results'] as List).single;
    if (result is! Map<String, dynamic> ||
        result['operationUuid'] != envelope['operationUuid'] ||
        !['SYNCED', 'CONFLICT', 'FAILED'].contains(result['status']) ||
        result['retryable'] is! bool ||
        result['status'] == 'SYNCED' &&
            (result['sequence'] is! int ||
                (result['sequence'] as int) < 0 ||
                result['targetId'] != envelope['targetId'])) {
      throw const ApiException(
          'Phản hồi đồng bộ chưa hợp lệ. Giữ nguyên mã thao tác để thử lại.');
    }
    return result;
  }
}
