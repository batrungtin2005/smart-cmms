import 'dart:async';
import 'package:flutter/material.dart';

import '../../../core/local/local_operation.dart';
import '../../../core/network/api_client.dart';
import '../domain/local_work_orders.dart';
import '../domain/sync_work_orders.dart';
import '../domain/work_order.dart';
import '../domain/sync_conflict.dart';

class SyncQueuePage extends StatefulWidget {
  const SyncQueuePage(
      {super.key,
      required this.local,
      required this.userId,
      required this.onClose,
      this.onSessionExpired});
  final LocalWorkOrders local;
  final String userId;
  final VoidCallback onClose;
  final Future<void> Function()? onSessionExpired;
  @override
  State<SyncQueuePage> createState() => _SyncQueuePageState();
}

class _SyncQueuePageState extends State<SyncQueuePage> {
  late Future<List<LocalOperation>> _items;
  StreamSubscription<void>? _events, _connection;
  String? _error;
  bool _busy = false;
  bool _confirming = false;
  SyncWorkOrders? get _sync =>
      widget.local is SyncWorkOrders ? widget.local as SyncWorkOrders : null;
  @override
  void initState() {
    super.initState();
    _items = widget.local.queuedOperations(widget.userId);
    _events = _sync?.syncChanges.listen((_) => _reload());
    _connection = widget.local.connectionChanges.listen((_) => _reload());
  }

  void _reload() {
    if (mounted) {
      setState(() {
        _items = widget.local.queuedOperations(widget.userId);
      });
    }
  }

  @override
  void dispose() {
    unawaited(_events?.cancel());
    unawaited(_connection?.cancel());
    super.dispose();
  }

  Future<void> _perform(Future<void> Function() action) async {
    if (_busy || _sync?.syncing == true) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      if (mounted && e.statusCode == 401) {
        await widget.onSessionExpired?.call();
      }
      if (mounted) setState(() => _error = e.message);
    } on WorkOrderValidation catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) {
        setState(() =>
            _error = 'Chưa hoàn tất đồng bộ. Dữ liệu vẫn được giữ để thử lại.');
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        _reload();
      }
    }
  }

  Future<void> _resolve(LocalOperation item) async {
    if (_confirming || _busy || _sync?.syncing == true) return;
    _confirming = true;
    bool? confirmed;
    try {
      confirmed = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
                  title: const Text('Hủy thao tác trên máy?'),
                  content: const Text(
                      'Tất cả thay đổi bị từ chối của phiếu này, gồm thao tác phụ thuộc, sẽ ngừng áp dụng trên máy. '
                      'App tải lại dữ liệu máy chủ; nội dung và bản nháp cũ vẫn được giữ để tham khảo. '
                      'Yêu cầu vật tư đã lưu trên máy chủ giữ trạng thái hiện tại.'),
                  actions: [
                    TextButton(
                        onPressed: () => Navigator.pop(context, false),
                        child: const Text('Giữ lại')),
                    FilledButton(
                        onPressed: () => Navigator.pop(context, true),
                        child: const Text('Hủy thao tác'))
                  ]));
    } finally {
      _confirming = false;
    }
    if (confirmed == true && mounted) {
      await _perform(
          () => _sync!.useServerVersion(widget.userId, item.targetId));
    }
  }

  Future<void> _retry(LocalOperation item) async {
    if (_confirming || _busy || _sync?.syncing == true) return;
    _confirming = true;
    bool? confirmed;
    try {
      confirmed = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
                  title: const Text('Thử lại thao tác?'),
                  content: Text(SyncConflict.unknown(item)
                      ? 'App gửi lại nguyên mã và nội dung đã lưu để xác nhận kết quả, tránh ghi trùng.'
                      : 'App sẽ tải trạng thái phiếu mới nhất, kiểm tra lại nội dung rồi tạo một lần thử mới. '
                          'Thao tác bị từ chối vẫn được giữ trong lịch sử. Hãy kiểm tra với thủ kho trước nếu có lỗi vật tư.'),
                  actions: [
                    TextButton(
                        onPressed: () => Navigator.pop(context, false),
                        child: const Text('Giữ lại')),
                    FilledButton(
                        onPressed: () => Navigator.pop(context, true),
                        child: const Text('Thử lại'))
                  ]));
    } finally {
      _confirming = false;
    }
    if (confirmed == true && mounted) {
      await _perform(() => _sync!.retryOperation(widget.userId, item.uuid));
    }
  }

  static const _types = {
    'START_WORK_ORDER': 'Bắt đầu công việc',
    'RESUME_WORK_ORDER': 'Tiếp tục công việc',
    'PAUSE_WORK_ORDER': 'Tạm dừng công việc',
    'COMPLETE_WORK_ORDER': 'Ghi hoàn thành',
    'REQUEST_MATERIALS': 'Yêu cầu vật tư',
    'CANCEL_MATERIAL_REQUEST': 'Hủy yêu cầu vật tư'
  };
  static const _statuses = {
    'PENDING': 'Chờ đồng bộ',
    'SYNCED': 'Đã đồng bộ',
    'CONFLICT': 'Xung đột, cần kiểm tra',
    'FAILED': 'Gửi chưa thành công'
  };
  @override
  Widget build(BuildContext context) => PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) widget.onClose();
      },
      child: Scaffold(
          appBar: AppBar(
              title: const Text('Trạng thái đồng bộ'),
              leading: IconButton(
                  onPressed: widget.onClose,
                  tooltip: 'Quay lại',
                  icon: const Icon(Icons.arrow_back)),
              actions: [
                IconButton(
                    tooltip: 'Cập nhật hàng đợi',
                    onPressed: _reload,
                    icon: const Icon(Icons.refresh))
              ]),
          body: FutureBuilder<List<LocalOperation>>(
              future: _items,
              builder: (context, snapshot) {
                if (!snapshot.hasData &&
                    snapshot.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snapshot.hasError) {
                  return const Center(
                      child: Text(
                          'Không đọc được hàng đợi trên máy. Hãy thử tải lại.'));
                }
                final items = snapshot.data ?? [];
                final busy = _busy || _sync?.syncing == true;
                final active = items.where((o) => !o.resolved).toList();
                final retried = items
                    .map((o) => o.payload['retryOf'])
                    .whereType<String>()
                    .toSet();
                final reviewable = active
                    .where((o) =>
                        o.status == 'CONFLICT' ||
                        o.status == 'FAILED' && !o.retryable)
                    .map((o) => o.targetId)
                    .toSet()
                  ..removeWhere((id) => active.any((o) =>
                      o.targetId == id &&
                      (o.status == 'PENDING' ||
                          o.status == 'FAILED' && o.retryable)));
                return ListView(padding: const EdgeInsets.all(16), children: [
                  Card(
                      child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Text(widget.local.offline
                              ? 'Đang mất mạng. Thao tác được giữ trên máy; app sẽ thử đồng bộ khi có kết nối.'
                              : 'App tự đồng bộ khi mở hoặc có mạng lại. Kiểm tra kết quả từng thao tác bên dưới.'))),
                  FilledButton.icon(
                      onPressed: busy || _sync?.syncAvailable != true
                          ? null
                          : () =>
                              _perform(() => _sync!.synchronize(widget.userId)),
                      icon: busy
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.sync),
                      label: Text(busy ? 'Đang đồng bộ…' : 'Đồng bộ ngay')),
                  const SizedBox(height: 12),
                  Text(
                      'Đang chờ: ${active.where((o) => o.status == 'PENDING').length} · '
                      'Đã đồng bộ: ${items.where((o) => o.status == 'SYNCED').length} · '
                      'Cần kiểm tra: ${active.where((o) => o.status == 'CONFLICT' || o.status == 'FAILED').length}'),
                  if (_error != null)
                    Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text(_error!,
                            style: TextStyle(
                                color: Theme.of(context).colorScheme.error))),
                  if (items.isEmpty)
                    const Padding(
                        padding: EdgeInsets.all(24),
                        child: Text('Chưa có thao tác chờ đồng bộ.')),
                  for (final item in items)
                    Card(
                        child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(_types[item.type] ?? item.type,
                                      style: const TextStyle(
                                          fontWeight: FontWeight.bold)),
                                  Text(item.payload['workOrderCode']
                                          as String? ??
                                      item.targetId),
                                  Text(item.resolved
                                      ? retried.contains(item.uuid)
                                          ? 'Đã tạo lần thử mới; giữ để tham khảo'
                                          : 'Đã hủy thao tác trên máy; giữ để tham khảo'
                                      : _statuses[item.status] ?? item.status),
                                  Text('Lưu lúc: ${item.createdAt.toLocal()}'),
                                  SelectableText('Mã thao tác: ${item.uuid}'),
                                  if (item.error != null) Text(item.error!),
                                  if (!item.resolved &&
                                      (item.status == 'CONFLICT' ||
                                          item.status == 'FAILED'))
                                    Container(
                                        margin: const EdgeInsets.symmetric(
                                            vertical: 8),
                                        padding: const EdgeInsets.all(12),
                                        decoration: BoxDecoration(
                                            color: Theme.of(context)
                                                .colorScheme
                                                .errorContainer,
                                            borderRadius:
                                                BorderRadius.circular(8)),
                                        child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(SyncConflict.title(item),
                                                  style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight.bold)),
                                              Text(SyncConflict.guidance(item)),
                                            ])),
                                  if (item.payload['partLabels'] is List)
                                    for (final part
                                        in (item.payload['partLabels'] as List)
                                            .whereType<Map>())
                                      Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                                '${part['name']} (${part['code']}) · Yêu cầu: ${part['quantity']} ${part['unit'] ?? ''}'),
                                            if (part['stockAtSelection'] is int)
                                              Text(
                                                  'Tồn khi chọn: ${part['stockAtSelection']} ${part['unit'] ?? ''}'),
                                          ]),
                                  if (item.status == 'FAILED' &&
                                      item.retryable &&
                                      !item.resolved)
                                    const Text(
                                        'Sẽ thử lại cùng mã thao tác, không tạo thao tác mới.'),
                                  for (final field in const {
                                    'rootCause': 'Nguyên nhân',
                                    'solution': 'Cách xử lý',
                                    'completionNotes': 'Ghi chú',
                                    'reason': 'Lý do',
                                    'notes': 'Ghi chú vật tư'
                                  }.entries)
                                    if (item.payload[field.key] is String &&
                                        (item.payload[field.key] as String)
                                            .isNotEmpty)
                                      SelectableText(
                                          '${field.value}: ${item.payload[field.key]}'),
                                  if (!item.resolved &&
                                      item.status != 'SYNCED' &&
                                      _sync?.syncAvailable == true) ...[
                                    TextButton.icon(
                                        onPressed: busy ||
                                                widget.local.offline ||
                                                SyncConflict.retryBlocked(
                                                        item, items) !=
                                                    null
                                            ? null
                                            : () => _retry(item),
                                        icon: const Icon(Icons.refresh),
                                        label: const Text('Thử lại (Retry)')),
                                    if (SyncConflict.retryBlocked(item, items)
                                        case final String blocked)
                                      Text(blocked),
                                  ],
                                  if (reviewable.contains(item.targetId) &&
                                      !item.resolved &&
                                      item.status != 'SYNCED')
                                    TextButton(
                                        onPressed: busy ||
                                                widget.local.offline ||
                                                _sync?.syncAvailable != true
                                            ? null
                                            : () => _resolve(item),
                                        child: const Text(
                                            'Hủy thao tác (Discard)')),
                                ]))),
                ]);
              })));
}
