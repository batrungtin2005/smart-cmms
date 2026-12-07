import 'dart:async';
import 'package:flutter/material.dart';
import '../domain/asset_details.dart';
import '../domain/asset_repository.dart';
import 'asset_history_controller.dart';

class AssetHistorySection extends StatefulWidget {
  const AssetHistorySection(
      {super.key,
      required this.repository,
      required this.assetId,
      required this.onSessionExpired});
  final AssetRepository repository;
  final String assetId;
  final Future<void> Function() onSessionExpired;
  @override
  State<AssetHistorySection> createState() => _AssetHistorySectionState();
}

class _AssetHistorySectionState extends State<AssetHistorySection> {
  late final AssetHistoryController _controller;
  int _visibleCount = 10;
  static const _events = {
    'BREAKDOWN': 'Sự cố',
    'CORRECTIVE_REPAIR': 'Sửa chữa',
    'PREVENTIVE_MAINTENANCE': 'Bảo trì định kỳ',
    'INSPECTION': 'Kiểm tra',
    'PART_REPLACEMENT': 'Thay phụ tùng',
    'CALIBRATION': 'Hiệu chuẩn'
  };

  @override
  void initState() {
    super.initState();
    _controller = AssetHistoryController(widget.repository, widget.assetId);
    unawaited(_load());
  }

  Future<void> _load({bool refresh = false}) async {
    await _controller.load(refresh: refresh);
    if (mounted && _controller.sessionExpired) await widget.onSessionExpired();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  String _date(DateTime time) {
    final d = time.toLocal();
    String two(int value) => value.toString().padLeft(2, '0');
    return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
  }

  String _hours(double? value) => value == null
      ? 'Chưa có dữ liệu'
      : '${value.toStringAsFixed(2).replaceFirst('.', ',')} giờ';
  Widget _text(String label, String? value) => value == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: SelectableText('$label: $value'));

  Widget _entry(MaintenanceEntry e) => ExpansionTile(
          key: ValueKey('history-entry-${e.id}'),
          tilePadding: EdgeInsets.zero,
          childrenPadding: const EdgeInsets.only(bottom: 12),
          title: Text(e.title),
          subtitle: Text(
              '${_events[e.eventType] ?? 'Bảo trì'} · ${_date(e.createdAt)}'),
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _text('Thực hiện', e.performedBy),
            _text('Phiếu công việc', e.workOrderCode),
            _text('Mô tả', e.description),
            _text('Nguyên nhân', e.failureCause),
            _text('Cách xử lý', e.actionTaken),
            if (e.breakdownTime != null)
              _text('Thời điểm sự cố', _date(e.breakdownTime!)),
            if (e.repairStartTime != null)
              _text('Bắt đầu sửa', _date(e.repairStartTime!)),
            if (e.repairEndTime != null)
              _text('Kết thúc sửa', _date(e.repairEndTime!)),
            if (e.actualRepairTimeHours != null)
              _text('Giờ sửa thực tế', _hours(e.actualRepairTimeHours)),
            if (e.downtimeHours != null)
              _text('Giờ dừng máy', _hours(e.downtimeHours)),
            if (e.partsReplaced.isNotEmpty) ...[
              const Text('Phụ tùng đã thay',
                  style: TextStyle(fontWeight: FontWeight.w600)),
              for (final p in e.partsReplaced)
                _text('${p.name} (${p.code})',
                    'Số lượng ${p.quantity == p.quantity.roundToDouble() ? p.quantity.toInt() : p.quantity}'),
            ],
          ]);

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final h = _controller.history;
        final visible =
            h?.timeline.take(_visibleCount).toList() ?? <MaintenanceEntry>[];
        return Card(
            child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(children: [
                        const Expanded(
                            child: Text('Lịch sử bảo trì',
                                style: TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.bold))),
                        IconButton(
                            tooltip: 'Tải lại lịch sử',
                            onPressed: _controller.loading
                                ? null
                                : () => _load(refresh: true),
                            icon: const Icon(Icons.refresh)),
                      ]),
                      if (_controller.loading)
                        const Padding(
                            padding: EdgeInsets.all(16),
                            child: Center(
                                child: Column(children: [
                              CircularProgressIndicator(),
                              SizedBox(height: 8),
                              Text('Đang tải lịch sử bảo trì…')
                            ]))),
                      if (_controller.error != null) ...[
                        Text(_controller.error!,
                            style: TextStyle(
                                color: Theme.of(context).colorScheme.error)),
                        if (h != null)
                          const Text('Đang hiển thị lịch sử đã tải trước đó.'),
                        TextButton(
                            onPressed: _controller.loading
                                ? null
                                : () => _load(refresh: true),
                            child: const Text('Thử lại lịch sử')),
                      ],
                      if (h != null) ...[
                        if (h.fromLocalCache)
                          const Text('Lịch sử đã lưu trên máy',
                              style: TextStyle(fontWeight: FontWeight.w600)),
                        Text('Tải về lúc: ${_date(h.loadedAt)}'),
                        const SizedBox(height: 8),
                        Text('Tổng cộng ${h.totalEvents} sự kiện'),
                        Text('Sự cố được tính: ${h.metrics.totalFailures}'),
                        Text(
                            'Tổng giờ dừng: ${_hours(h.metrics.totalDowntimeHours)}'),
                        Text(
                            'Tổng giờ sửa: ${_hours(h.metrics.totalRepairHours)}'),
                        Text('MTTR: ${_hours(h.metrics.mttrHours)}'),
                        const SizedBox(height: 8),
                        if (h.timeline.isEmpty)
                          const Text('Thiết bị chưa có lịch sử bảo trì.'),
                        for (final entry in visible) _entry(entry),
                        if (visible.length < h.totalEvents)
                          TextButton.icon(
                              onPressed: () => setState(() {
                                    _visibleCount += 10;
                                  }),
                              icon: const Icon(Icons.expand_more),
                              label: Text(
                                  'Xem thêm lịch sử (${visible.length}/${h.totalEvents})')),
                      ],
                    ])));
      });
}
