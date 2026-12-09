import 'package:uuid/uuid.dart';
import '../../../core/local/local_operation.dart';
import '../domain/work_order.dart';
import '../domain/work_order_repository.dart';

class WorkOrderRetry {
  const WorkOrderRetry(this.payload, this.projection, [this.material]);
  final Map<String, dynamic> payload;
  final WorkOrder projection;
  final MaterialRequest? material;
}

/// Revalidate the saved intent against fresh data. Never replay a direct POST.
Future<WorkOrderRetry> prepareWorkOrderRetry({
  required LocalOperation source,
  required List<LocalOperation> all,
  required WorkOrder current,
  required String user,
  required DateTime now,
  required int pendingMaterials,
  required WorkOrderRepository remote,
}) async {
  if (current.technicianId != user ||
      current.syncSequence == null ||
      current.syncSequence! < 0) {
    throw const WorkOrderValidation(
        'Chưa xác minh được người nhận và phiên bản phiếu. Hãy tải lại công việc.');
  }
  final p = source.payload;
  WorkOrder projected = current;
  final payload = <String, dynamic>{};
  MaterialRequest? material;
  String text(String field) {
    final value = p[field];
    if (value != null && value is! String) {
      throw const WorkOrderValidation(
          'Nội dung cũ không hợp lệ. Hãy kiểm tra và nhập lại.');
    }
    return (value as String? ?? '').trim();
  }

  void require(bool condition, String message) {
    if (!condition) throw WorkOrderValidation(message);
  }

  String reason() {
    final value = text('reason');
    require(value.isNotEmpty && value.length <= 1000,
        'Cần nhập lại lý do hợp lệ trước khi thử lại.');
    return value;
  }

  switch (source.type) {
    case 'START_WORK_ORDER':
      require(
          [WorkOrderStatus.assigned, WorkOrderStatus.reworkRequired]
              .contains(current.status),
          'Phiếu đã đổi trạng thái. Hãy hủy thay đổi trên máy và mở lại công việc.');
      projected =
          current.copyWith(status: WorkOrderStatus.inProgress, startedAt: now);
    case 'RESUME_WORK_ORDER':
      require(current.status == WorkOrderStatus.onHold,
          'Chỉ tiếp tục được phiếu đang tạm dừng.');
      projected = current.copyWith(status: WorkOrderStatus.inProgress);
    case 'PAUSE_WORK_ORDER':
      require(
          current.canComplete(user), 'Chỉ tạm dừng được phiếu đang thực hiện.');
      payload['reason'] = reason();
      projected = current.copyWith(status: WorkOrderStatus.onHold);
    case 'COMPLETE_WORK_ORDER':
      require(current.canComplete(user),
          'Phiếu phải đang thực hiện mới được hoàn thành.');
      require(pendingMaterials == 0,
          'Còn yêu cầu vật tư chờ duyệt. Chưa thể thử hoàn thành.');
      final draft = CompletionDraft(
          rootCause: text('rootCause'),
          solution: text('solution'),
          notes: text('completionNotes'));
      draft.validate();
      payload.addAll({
        'rootCause': draft.rootCause,
        'solution': draft.solution,
        'completionNotes': draft.notes
      });
      projected = current.copyWith(
          status: WorkOrderStatus.completed,
          completedAt: now,
          rootCause: draft.rootCause,
          solution: draft.solution,
          completionNotes: draft.notes);
    case 'REQUEST_MATERIALS':
      require(current.canRequestMaterials(user),
          'Phiếu không còn cho phép yêu cầu vật tư.');
      final items = p['items'], labels = p['partLabels'];
      require(
          items is List &&
              labels is List &&
              items.isNotEmpty &&
              items.length <= 50 &&
              items.length == labels.length,
          'Cần chọn lại danh sách phụ tùng hợp lệ.');
      final selections = <PartSelection>[];
      final ids = <String>{};
      for (var i = 0; i < (items as List).length; i++) {
        final item = items[i], label = (labels as List)[i];
        require(
            item is Map &&
                item['partId'] is String &&
                item['quantity'] is int &&
                item['quantity'] > 0 &&
                item['quantity'] <= 1000000 &&
                label is Map &&
                label['code'] is String,
            'Cần kiểm tra lại mã phụ tùng và số lượng.');
        final id = (item as Map)['partId'] as String;
        require(ids.add(id), 'Danh sách phụ tùng bị trùng. Hãy nhập lại.');
        final page =
            await remote.parts(user, search: (label as Map)['code'] as String);
        final part = page.items.where((part) => part.id == id).firstOrNull;
        require(part != null,
            'Phụ tùng không còn trong danh mục đang hoạt động. Hãy chọn lại vật tư.');
        selections.add(PartSelection(part!, item['quantity'] as int));
      }
      final draft = MaterialDraft(parts: selections, notes: text('notes'));
      draft.validate();
      material = MaterialRequest(
          id: const Uuid().v4(),
          workOrderId: current.id,
          requestedById: user,
          status: MaterialStatus.pending,
          notes: draft.notes,
          createdAt: now,
          pendingSync: true,
          items: selections
              .map((s) => UsedPart(
                  partId: s.part.id,
                  code: s.part.code,
                  name: s.part.name,
                  unit: s.part.unit,
                  quantity: s.quantity))
              .toList());
      // Requesting does not reserve stock. The warehouse still approves issuance.
      payload.addAll({
        'items': selections
            .map((s) => {'partId': s.part.id, 'quantity': s.quantity})
            .toList(),
        'partLabels': selections
            .map((s) => {
                  'code': s.part.code,
                  'name': s.part.name,
                  'quantity': s.quantity,
                  'stockAtSelection': s.part.stock,
                  'unit': s.part.unit
                })
            .toList(),
        'notes': draft.notes,
        'localRequestId': material.id
      });
    case 'CANCEL_MATERIAL_REQUEST':
      require(current.canRequestMaterials(user),
          'Phiếu không còn cho phép xử lý yêu cầu vật tư.');
      String? requestId = p['requestId'] as String?;
      if (p['localRequest'] == true) {
        final parent = all
            .where((op) =>
                op.targetId == source.targetId &&
                op.type == 'REQUEST_MATERIALS' &&
                op.status == 'SYNCED' &&
                op.payload['localRequestId'] == requestId)
            .firstOrNull;
        requestId = parent?.result?['data']?['requestId'] as String?;
      }
      require(
          requestId != null, 'Chưa xác minh được yêu cầu vật tư trên máy chủ.');
      final request = await remote.materialDetail(
          MaterialRequest(
              id: requestId!,
              workOrderId: current.id,
              requestedById: user,
              status: MaterialStatus.pending),
          user);
      require(
          request.workOrderId == current.id &&
              request.requestedById == user &&
              request.status == MaterialStatus.pending,
          'Yêu cầu vật tư không còn ở trạng thái chờ do bạn gửi.');
      final why = reason();
      payload.addAll(
          {'requestId': request.id, 'localRequest': false, 'reason': why});
      material = request.cancelled(why);
    default:
      throw const WorkOrderValidation(
          'Loại thao tác này cần kiểm tra và nhập lại từ công việc.');
  }
  return WorkOrderRetry(
      payload, projected.copyWith(pendingSync: true), material);
}
