import 'dart:async';
import 'package:smart_cmms_mobile/core/local/local_operation.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/local_work_orders.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/sync_work_orders.dart';
import 'package:smart_cmms_mobile/features/work_orders/domain/work_order.dart';
import 'work_order_fixtures.dart';

class SyncWidgetRepository extends FakeWorkOrderRepository
    implements LocalWorkOrders, SyncWorkOrders {
  final events = StreamController<void>.broadcast(),
      connections = StreamController<void>.broadcast();
  List<LocalOperation> items = [];
  int calls = 0, resolutions = 0;
  int retries = 0;
  String? retriedUuid;
  Future<void>? retryPending;
  Future<void>? resolutionPending;
  Future<void>? syncPending;
  Future<void> Function(String user, String uuid)? retryHook;
  Future<void> Function(String user, String id)? resolutionHook;
  Future<List<LocalOperation>> Function(String user)? readHook;
  final readUsers = <String>[];
  final retryRequests = <({String user, String uuid})>[];
  final resolutionRequests = <({String user, String id})>[];
  final syncUsers = <String>[];
  bool available = true;
  Object? error;
  @override
  bool offline = false;
  @override
  bool syncing = false;
  @override
  bool get syncAvailable => available;
  @override
  Stream<void> get syncChanges => events.stream;
  @override
  Stream<void> get connectionChanges => connections.stream;
  @override
  Future<void> recheckConnection() async {}
  @override
  Future<void> synchronize(String user, {bool manual = true}) async {
    calls++;
    syncUsers.add(user);
    if (error != null) throw error!;
    await syncPending;
    items = items
        .map((o) => !o.resolved &&
                (o.status == 'PENDING' || o.status == 'FAILED' && o.retryable)
            ? copyOperation(o, status: 'SYNCED', retryable: false)
            : o)
        .toList();
    events.add(null);
  }

  @override
  Future<void> retryOperation(String user, String operationUuid) async {
    retries++;
    retriedUuid = operationUuid;
    retryRequests.add((user: user, uuid: operationUuid));
    if (error != null) throw error!;
    await retryPending;
    await retryHook?.call(user, operationUuid);
  }

  @override
  Future<void> useServerVersion(String user, String id) async {
    resolutions++;
    resolutionRequests.add((user: user, id: id));
    if (error != null) throw error!;
    await resolutionPending;
    await resolutionHook?.call(user, id);
    items = items
        .map((o) => o.targetId == id && !o.resolved && o.status != 'SYNCED'
            ? copyOperation(o, resolved: true)
            : o)
        .toList();
    events.add(null);
  }

  @override
  Future<List<LocalOperation>> queuedOperations(String user) async {
    readUsers.add(user);
    return readHook != null ? await readHook!(user) : List.unmodifiable(items);
  }

  @override
  Future<SavedWorkDraft?> loadDraft(String user, String id) async => null;
  @override
  Future<void> saveDraft(String user, String id, SavedWorkDraft draft) async {}
  @override
  Future<void> deleteDraft(String user, String id) async {}
}

LocalOperation copyOperation(LocalOperation op,
        {String? status, bool? resolved, bool? retryable}) =>
    LocalOperation(
        uuid: op.uuid,
        type: op.type,
        targetId: op.targetId,
        payload: op.payload,
        createdAt: op.createdAt,
        status: status ?? op.status,
        resolved: resolved ?? op.resolved,
        retryable: retryable ?? op.retryable,
        envelope: op.envelope,
        result: op.result,
        error: op.error);
