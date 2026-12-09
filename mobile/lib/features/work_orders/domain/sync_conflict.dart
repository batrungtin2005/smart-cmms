import '../../../core/local/local_operation.dart';

/// A transport retry has an unknown outcome. A confirmed conflict is terminal
/// on the backend and must become a separate, explicitly approved intent.
class SyncConflict {
  static bool terminal(LocalOperation op) =>
      !op.resolved &&
      (op.status == 'CONFLICT' || op.status == 'FAILED' && !op.retryable);

  static bool unknown(LocalOperation op) =>
      !op.resolved &&
      (op.status == 'PENDING' || op.status == 'FAILED' && op.retryable);

  static String? retryBlocked(LocalOperation op, List<LocalOperation> all) {
    if (op.resolved || op.status == 'SYNCED') return 'Thao tác đã xử lý.';
    if (unknown(op)) return null;
    if (op.status != 'CONFLICT' ||
        op.result?['code'] == 'IDEMPOTENCY_KEY_REUSED') {
      return 'Cần kiểm tra nội dung và lấy dữ liệu máy chủ trước khi nhập lại.';
    }
    if (all.any((other) =>
        other.uuid != op.uuid &&
        other.targetId == op.targetId &&
        !other.resolved &&
        other.status != 'SYNCED')) {
      return 'Phiếu còn thao tác liên quan. Hủy thay đổi của phiếu, kiểm tra dữ liệu máy chủ rồi nhập lại theo thứ tự.';
    }
    return null;
  }

  static bool stockRelated(LocalOperation op) {
    final message =
        '${op.error ?? ''} ${op.result?['error'] ?? ''}'.toLowerCase();
    return message.contains('stock') ||
        message.contains('tồn kho') ||
        op.result?['code'] == 'INSUFFICIENT_STOCK';
  }

  static String title(LocalOperation op) {
    if (stockRelated(op)) return 'Cần kiểm tra vật tư và tồn kho';
    return switch (op.result?['code']) {
      'IDEMPOTENCY_KEY_REUSED' => 'Mã thao tác đã được dùng cho nội dung khác',
      'DEPENDENCY_FAILED' ||
      'DEPENDENCY_MISSING' ||
      'DEPENDENCY_TIME' =>
        'Thao tác trước chưa được chấp nhận',
      'MISSING_BASE_SEQUENCE' => 'Dữ liệu cũ cần được tải lại',
      'HTTP_403' || 'HTTP_404' => 'Cần kiểm tra quyền nhận công việc',
      _ => op.status == 'CONFLICT'
          ? 'Thao tác chưa được máy chủ chấp nhận'
          : 'Chưa nhận được kết quả thành công',
    };
  }

  static String guidance(LocalOperation op) => stockRelated(op)
      ? 'Đối chiếu phụ tùng và số lượng yêu cầu bên dưới với thủ kho. '
          'Máy chủ có thể từ chối vì thiếu hàng hoặc phụ tùng không còn hoạt động. '
          'Sau khi kiểm tra, thử lại hoặc hủy thay đổi trên máy. Yêu cầu vật tư vẫn cần thủ kho duyệt.'
      : unknown(op)
          ? 'Thử lại sẽ dùng nguyên mã và nội dung đã lưu để tránh ghi trùng.'
          : 'Kiểm tra nội dung và trạng thái phiếu trước khi thử lại. '
              'Hủy thao tác sẽ lấy dữ liệu máy chủ và giữ nội dung cũ trong lịch sử.';
}
