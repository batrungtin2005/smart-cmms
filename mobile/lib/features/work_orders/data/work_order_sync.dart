import '../../../core/local/local_operation.dart';
import '../../../core/local/local_store.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/connection_monitor.dart';
import '../domain/work_order.dart';
import '../domain/work_order_repository.dart';
import 'api_sync_gateway.dart';
import 'work_order_codec.dart';
import 'work_order_retry.dart';
import '../domain/sync_conflict.dart';
import 'package:uuid/uuid.dart';

/// One operation per batch avoids rejecting descendants of a temporary failure.
/// Independent Work Orders continue even if one chain needs user review.
class WorkOrderSync {
  WorkOrderSync(
      {required this.store,
      required this.remote,
      required this.gateway,
      required this.connection,
      required this.changed,
      this.checkAccess});
  final LocalStore store;
  final WorkOrderRepository remote;
  final SyncGateway gateway;
  final ConnectionMonitor connection;
  final void Function() changed;
  final Future<void> Function(String user)? checkAccess;

  Future<void> _result(
      String user, LocalOperation op, String status, String code, String error,
      {bool retryable = false}) async {
    await store.recordResult(user, op.uuid, {
      'operationUuid': op.uuid,
      'status': status,
      'code': code,
      'error': error,
      'retryable': retryable
    });
    changed();
  }

  Map<String, dynamic> _envelope(LocalOperation op, List<LocalOperation> all) {
    final p = op.payload;
    final payload = switch (op.type) {
      'START_WORK_ORDER' || 'RESUME_WORK_ORDER' => <String, dynamic>{},
      'PAUSE_WORK_ORDER' => <String, dynamic>{'reason': p['reason']},
      'COMPLETE_WORK_ORDER' => <String, dynamic>{
          'rootCause': p['rootCause'],
          'solution': p['solution'],
          'completionNotes': p['completionNotes']
        },
      'REQUEST_MATERIALS' => <String, dynamic>{
          'items': p['items'],
          'notes': p['notes']
        },
      'CANCEL_MATERIAL_REQUEST' => <String, dynamic>{
          if (p['localRequest'] != true) 'requestId': p['requestId'],
          if (p['localRequest'] == true)
            'requestOperationUuid': all
                .where((o) =>
                    o.type == 'REQUEST_MATERIALS' &&
                    o.targetId == op.targetId &&
                    o.payload['localRequestId'] == p['requestId'])
                .firstOrNull
                ?.uuid,
          'reason': p['reason']
        },
      _ => throw const WorkOrderValidation('Loại thao tác chưa được hỗ trợ.'),
    };
    return {
      'operationUuid': op.uuid,
      'type': op.type,
      'targetId': op.targetId,
      'occurredAt': op.createdAt.toUtc().toIso8601String(),
      if (p['dependsOn'] != null)
        'dependsOn': p['dependsOn']
      else
        'expectedSequence': p['baseSequence'],
      'payload': payload
    };
  }

  Future<void> run(String user) async {
    final initial = await store.operations(user);
    final blocked = <String>{};
    for (final op in initial) {
      if (op.resolved || op.status == 'SYNCED') continue;
      await checkAccess?.call(user);
      final all = await store.operations(user);
      final terminal = all.any((o) =>
          o.targetId == op.targetId &&
          !o.resolved &&
          (o.status == 'CONFLICT' || o.status == 'FAILED' && !o.retryable));
      if (terminal && op.envelope == null) {
        if (op.status == 'PENDING' && op.envelope == null) {
          await _result(user, op, 'CONFLICT', 'DEPENDENCY_FAILED',
              'Công việc có thao tác bị từ chối. Kiểm tra và lấy lại dữ liệu máy chủ.');
        }
        continue;
      }
      if (op.status == 'CONFLICT' || op.status == 'FAILED' && !op.retryable) {
        continue;
      }
      if (blocked.contains(op.targetId)) continue;
      if (op.envelope == null &&
          op.payload['dependsOn'] == null &&
          op.payload['baseSequence'] is! int) {
        await _result(user, op, 'CONFLICT', 'MISSING_BASE_SEQUENCE',
            'Thao tác từ bản cũ thiếu phiên bản máy chủ. Giữ nội dung để tham khảo và lấy lại dữ liệu máy chủ.');
        continue;
      }
      if (op.envelope == null && op.payload['dependsOn'] != null) {
        final parent = all
            .where((o) =>
                o.uuid == op.payload['dependsOn'] && o.targetId == op.targetId)
            .firstOrNull;
        if (parent == null || parent.resolved) {
          await _result(user, op, 'CONFLICT', 'DEPENDENCY_MISSING',
              'Không tìm thấy thao tác trước đó. Cần kiểm tra công việc.');
          continue;
        }
        if (parent.status != 'SYNCED') {
          blocked.add(op.targetId);
          continue;
        }
      }
      final envelope = op.envelope ?? _envelope(op, all);
      await store.freeze(user, op.uuid, envelope);
      try {
        await checkAccess?.call(user);
        final result = await gateway.send(envelope);
        await store.recordResult(user, op.uuid, result);
        changed();
        if (result['status'] != 'SYNCED') blocked.add(op.targetId);
      } on ApiException catch (e) {
        if ([401, 403].contains(e.statusCode)) rethrow;
        final retryable = ![400, 422].contains(e.statusCode);
        await _result(
            user, op, 'FAILED', 'HTTP_${e.statusCode ?? 'UNKNOWN'}', e.message,
            retryable: retryable);
        blocked.add(op.targetId);
        if (e.isConnectionFailure) {
          connection.setOffline(true);
          break;
        }
      }
    }
    final after = await store.operations(user);
    for (final id in after.map((o) => o.targetId).toSet()) {
      if (after.any(
          (o) => o.targetId == id && !o.resolved && o.status != 'SYNCED')) {
        continue;
      }
      if (await store.read(user, 'projection', id) == null) continue;
      try {
        await refresh(user, id);
      } on ApiException catch (e) {
        if (e.statusCode == 401) rethrow;
        if (e.isConnectionFailure) connection.setOffline(true);
        // Receipts remain durable; refresh is retried on the next sync.
      }
    }
  }

  Map<String, Object?> _page(ResultPage<MaterialRequest> p) => {
        'items': p.items.map(encodeMaterial).toList(),
        'page': p.page,
        'totalPages': p.totalPages,
        'total': p.total
      };

  Future<void> refresh(String user, String id, {bool resolve = false}) async {
    await checkAccess?.call(user);
    late final WorkOrder order;
    late final ResultPage<MaterialRequest> materials, pending;
    try {
      order = await remote.detail(id, user);
      materials = await remote.materials(id, user);
      pending =
          await remote.materials(id, user, status: MaterialStatus.pending);
    } on ApiException catch (e) {
      if (![403, 404].contains(e.statusCode)) rethrow;
      await checkAccess?.call(user);
      await store.reconcile(user, id, null, null, null, resolve: resolve);
      changed();
      return;
    }
    await checkAccess?.call(user);
    await store.reconcile(
        user, id, encodeOrder(order), _page(materials), _page(pending),
        resolve: resolve);
    changed();
  }

  Future<void> resolve(String user, String id) async {
    final operations = (await store.operations(user))
        .where((o) => o.targetId == id && !o.resolved && o.status != 'SYNCED');
    if (operations.isEmpty) return;
    if (operations.any(
        (o) => o.status == 'PENDING' || o.status == 'FAILED' && o.retryable)) {
      throw const WorkOrderValidation(
          'Còn thao tác chưa rõ kết quả. Đồng bộ lại cùng UUID trước khi lấy phiên bản máy chủ.');
    }
    await refresh(user, id, resolve: true);
  }

  Future<void> retry(String user, String uuid) async {
    await checkAccess?.call(user);
    final all = await store.operations(user);
    final op = all.where((o) => o.uuid == uuid).firstOrNull;
    if (op == null) {
      throw const WorkOrderValidation(
          'Không tìm thấy thao tác của tài khoản này.');
    }
    if (op.resolved || op.status == 'SYNCED') return;
    final blocked = SyncConflict.retryBlocked(op, all);
    if (blocked != null) throw WorkOrderValidation(blocked);
    // Unknown result: run() will retry the immutable original envelope.
    if (SyncConflict.unknown(op)) return;
    final draft = await store.read(user, 'draft', op.targetId);
    if (draft?.data['reviewRequired'] == true) {
      throw const WorkOrderValidation(
          'Bản nháp còn yêu cầu đã gửi chưa rõ kết quả. Kiểm tra vật tư trên máy chủ trước khi thử lại.');
    }
    late final WorkOrder current;
    late final ResultPage<MaterialRequest> materials, pending;
    try {
      current = await remote.detail(op.targetId, user);
      materials = await remote.materials(op.targetId, user);
      pending = await remote.materials(op.targetId, user,
          status: MaterialStatus.pending);
    } on ApiException catch (e) {
      if ([403, 404].contains(e.statusCode)) {
        throw const WorkOrderValidation(
            'Phiếu không còn được giao cho bạn hoặc không còn truy cập được. Hãy hủy thay đổi trên máy để cập nhật.');
      }
      rethrow;
    }
    final now = DateTime.now().toUtc();
    final plan = await prepareWorkOrderRetry(
        source: op,
        all: all,
        current: current,
        user: user,
        now: now,
        pendingMaterials: pending.total,
        remote: remote);
    final replacement = LocalOperation(
        uuid: const Uuid().v4(),
        type: op.type,
        targetId: op.targetId,
        createdAt: now,
        payload: {
          ...plan.payload,
          'retryOf': op.uuid,
          'workOrderCode': current.code,
          'baseStatus': current.status.name,
          'baseSequence': current.syncSequence,
          'baseFetchedAt': now.toIso8601String(),
        });
    await checkAccess?.call(user);
    await store.reconcile(user, current.id, encodeOrder(current),
        _page(materials), _page(pending),
        resolve: true,
        replacement: replacement,
        projection: encodeOrder(plan.projection),
        material: plan.material == null
            ? null
            : {
                ...encodeMaterial(plan.material!),
                'pendingSync': true,
                if (op.type == 'CANCEL_MATERIAL_REQUEST')
                  '_serverRequest': true,
              });
    changed();
  }
}
