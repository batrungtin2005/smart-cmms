import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { HistoryService } from './history.service';
import {
  AssetHistory,
  MaintenanceEventType,
} from './entities/asset-history.entity';
import { Asset, AssetStatus } from '../assets/entities/asset.entity';
import { WorkOrder } from '../work-orders/entities/work-order.entity';
import { CreateAssetHistoryDto } from './dto/create-history.dto';

describe('HistoryService (Unit Tests)', () => {
  let service: HistoryService;
  let historyRepo: any;
  let assetRepo: any;
  let txHistoryRepo: any;
  let txAssetRepo: any;
  let txWorkOrderQb: any;
  let mockManager: any;

  const assetId = 'a0000000-0000-4000-8000-000000000001';
  const workOrderId = 'b0000000-0000-4000-8000-000000000001';
  const userId = 'c0000000-0000-4000-8000-000000000001';
  const locationId = 'd0000000-0000-4000-8000-000000000001';

  const makeAsset = (overrides: Partial<Asset> = {}): Asset =>
    ({
      id: assetId,
      assetCode: 'AST-001',
      name: 'Máy Phay CNC 5 Trục',
      category: 'Gia công CNC',
      status: AssetStatus.OPERATIONAL,
      operatingHours: 1200,
      totalFailures: 0,
      totalRepairTimeHours: 0,
      cachedMttrHours: 0,
      cachedMtbfHours: 0,
      lastFailureDate: null,
      isActive: true,
      location: { id: locationId, name: 'Phân xưởng CNC' } as any,
      historyLogs: [],
      ...overrides,
    }) as Asset;

  const makeHistory = (overrides: Partial<AssetHistory> = {}): AssetHistory =>
    ({
      id: 'e0000000-0000-4000-8000-000000000001',
      assetId,
      workOrderId: null,
      eventType: MaintenanceEventType.BREAKDOWN,
      title: 'Sự cố kẹt trục chính',
      description: 'Quá nhiệt vòng bi trục chính',
      breakdownTime: new Date('2026-12-01T08:00:00.000Z'),
      repairStartTime: new Date('2026-12-01T08:30:00.000Z'),
      repairEndTime: new Date('2026-12-01T10:30:00.000Z'),
      downtimeHours: 2.5,
      actualRepairTimeHours: 2,
      operatingHoursAtFailure: 1000,
      timeBetweenFailuresHours: 1000,
      isFailureCounted: true,
      failureCause: 'Mòn vòng bi',
      actionTaken: 'Thay vòng bi mới',
      statusBefore: AssetStatus.OPERATIONAL,
      statusAfter: AssetStatus.OPERATIONAL,
      partsReplaced: [],
      costParts: 0,
      costLabor: 0,
      totalCost: 0,
      performedById: userId,
      createdAt: new Date('2026-12-01T10:30:00.000Z'),
      ...overrides,
    }) as AssetHistory;

  const validationPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  beforeEach(() => {
    txHistoryRepo = {
      findOne: jest.fn(),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn((entity: any) => Promise.resolve({ id: 'saved-log-1', ...entity })),
    };

    txAssetRepo = {
      findOne: jest.fn(),
      save: jest.fn((entity: any) => Promise.resolve(entity)),
    };

    txWorkOrderQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn().mockResolvedValue(false),
    };

    mockManager = {
      getRepository: jest.fn((entity: any) => {
        if (entity === AssetHistory) return txHistoryRepo;
        if (entity === Asset) return txAssetRepo;
        if (entity === WorkOrder) {
          return { createQueryBuilder: jest.fn().mockReturnValue(txWorkOrderQb) };
        }
        throw new Error(`Unexpected repository: ${entity?.name}`);
      }),
      findOne: jest.fn(),
      create: jest.fn((_entity: any, data: any) => ({ ...data })),
      save: jest.fn((_entity: any, record: any) =>
        Promise.resolve({ id: 'saved-event-1', ...record }),
      ),
      query: jest.fn().mockResolvedValue([]),
    };

    historyRepo = {
      find: jest.fn(),
    };

    assetRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      manager: {
        transaction: jest.fn((cb: any) => cb(mockManager)),
      },
    };

    service = new HistoryService(historyRepo, assetRepo);
  });

  describe('DTO Validation Rules', () => {
    it('chấp nhận CreateAssetHistoryDto hợp lệ', async () => {
      const result = await validationPipe.transform(
        {
          assetId,
          eventType: MaintenanceEventType.BREAKDOWN,
          title: 'Hỏng cảm biến áp suất',
          actualRepairTimeHours: 1.5,
          downtimeHours: 2,
          operatingHoursAtFailure: 1200,
        },
        { type: 'body', metatype: CreateAssetHistoryDto },
      );

      expect(result.assetId).toBe(assetId);
      expect(result.eventType).toBe(MaintenanceEventType.BREAKDOWN);
      expect(result.actualRepairTimeHours).toBe(1.5);
    });

    it('từ chối CreateAssetHistoryDto khi thiếu trường bắt buộc hoặc sai enum/giá trị âm', async () => {
      await expect(
        validationPipe.transform(
          { assetId: 'not-a-uuid', eventType: 'INVALID', title: '' },
          { type: 'body', metatype: CreateAssetHistoryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        validationPipe.transform(
          {
            assetId,
            eventType: MaintenanceEventType.BREAKDOWN,
            title: 'Lỗi âm giờ sửa',
            actualRepairTimeHours: -1,
          },
          { type: 'body', metatype: CreateAssetHistoryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getHistoryByAsset', () => {
    it('trả về timeline lịch sử thiết bị theo thứ tự mới nhất trước kèm performedBy và workOrder', async () => {
      const logs = [makeHistory()];
      historyRepo.find.mockResolvedValue(logs);

      const result = await service.getHistoryByAsset(assetId);

      expect(result).toEqual(logs);
      expect(historyRepo.find).toHaveBeenCalledWith({
        where: { assetId },
        relations: ['performedBy', 'workOrder'],
        order: { createdAt: 'DESC' },
      });
    });
  });

  describe('createHistoryLog', () => {
    it('ném BadRequestException nếu truyền workOrderId trực tiếp vào API ghi lịch sử', async () => {
      await expect(
        service.createHistoryLog({
          assetId,
          workOrderId,
          eventType: MaintenanceEventType.CORRECTIVE_REPAIR,
          title: 'Ghi đè lịch sử WO',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(assetRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('ném NotFoundException nếu không tìm thấy thiết bị', async () => {
      txAssetRepo.findOne.mockResolvedValue(null);

      await expect(
        service.createHistoryLog({
          assetId,
          eventType: MaintenanceEventType.BREAKDOWN,
          title: 'Sự cố máy không tồn tại',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(txAssetRepo.findOne).toHaveBeenCalledWith({
        where: { id: assetId },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('ném ConflictException khi thiết bị đang có Work Order mở chưa đóng/hủy', async () => {
      txAssetRepo.findOne.mockResolvedValue(makeAsset());
      txWorkOrderQb.getExists.mockResolvedValue(true);

      await expect(
        service.createHistoryLog({
          assetId,
          eventType: MaintenanceEventType.BREAKDOWN,
          title: 'Sự cố khi đang có WO mở',
        }),
      ).rejects.toThrow(ConflictException);

      expect(txHistoryRepo.save).not.toHaveBeenCalled();
    });

    it('ghi log BREAKDOWN lần đầu: tự tính repairTime, downtime, TBF, giữ nguyên status và làm mới cached_mttr_hours / cached_mtbf_hours', async () => {
      const asset = makeAsset({
        status: AssetStatus.OPERATIONAL,
        operatingHours: 1000,
        totalFailures: 0,
        totalRepairTimeHours: 0,
      });
      txAssetRepo.findOne.mockResolvedValue(asset);
      txHistoryRepo.findOne.mockResolvedValue(null); // lần hỏng đầu tiên

      const breakdownTime = new Date('2026-12-05T08:00:00.000Z');
      const repairStartTime = new Date('2026-12-05T08:30:00.000Z');
      const repairEndTime = new Date('2026-12-05T11:00:00.000Z'); // repair=2.5h, downtime=3h

      const saved = await service.createHistoryLog({
        assetId,
        eventType: MaintenanceEventType.BREAKDOWN,
        title: 'Hỏng bơm thủy lực',
        breakdownTime,
        repairStartTime,
        repairEndTime,
      });

      expect(saved.actualRepairTimeHours).toBe(2.5);
      expect(saved.downtimeHours).toBe(3);
      expect(saved.operatingHoursAtFailure).toBe(1000);
      expect(saved.timeBetweenFailuresHours).toBe(1000);
      expect(saved.isFailureCounted).toBe(true);

      // Cập nhật bộ đếm nhưng TUYỆT ĐỐI KHÔNG đổi status của Asset
      expect(asset.totalFailures).toBe(1);
      expect(asset.totalRepairTimeHours).toBe(2.5);
      expect(asset.lastFailureDate).toEqual(breakdownTime);
      expect(asset.status).toBe(AssetStatus.OPERATIONAL);
      expect(txAssetRepo.save).toHaveBeenCalledWith(asset);

      // Làm mới cached_mttr_hours và cached_mtbf_hours qua refreshReliabilityCache
      expect(mockManager.query).toHaveBeenCalledTimes(1);
      const [sql, params] = mockManager.query.mock.calls[0];
      expect(sql).toContain('cached_mttr_hours=CASE WHEN metrics.failures>0 THEN metrics.repair/metrics.failures ELSE 0 END');
      expect(sql).toContain('cached_mtbf_hours=CASE WHEN metrics.failures>0 THEN operating_hours/metrics.failures ELSE 0 END');
      expect(params).toEqual([assetId]);
    });

    it('ghi log CORRECTIVE_REPAIR lần tiếp theo: tính TBF theo chênh lệch giờ chạy và chặn TBF âm', async () => {
      const asset = makeAsset({
        operatingHours: 1500,
        totalFailures: 1,
        totalRepairTimeHours: 2.5,
      });
      txAssetRepo.findOne.mockResolvedValue(asset);
      txHistoryRepo.findOne.mockResolvedValue(
        makeHistory({ operatingHoursAtFailure: 1000 }),
      );

      const saved = await service.createHistoryLog({
        assetId,
        eventType: MaintenanceEventType.CORRECTIVE_REPAIR,
        title: 'Sửa chữa lỗi servo trục X',
        actualRepairTimeHours: 3.5,
        downtimeHours: 4,
        operatingHoursAtFailure: 1450,
      });

      expect(saved.timeBetweenFailuresHours).toBe(450);
      expect(saved.isFailureCounted).toBe(true);
      expect(asset.totalFailures).toBe(2);
      expect(asset.totalRepairTimeHours).toBe(6);
      expect(mockManager.query).toHaveBeenCalledTimes(1);

      // Trường hợp giờ chạy nhập thấp hơn lần trước -> TBF = 0 (không âm)
      txHistoryRepo.findOne.mockResolvedValue(
        makeHistory({ operatingHoursAtFailure: 2000 }),
      );
      const clamped = await service.createHistoryLog({
        assetId,
        eventType: MaintenanceEventType.CORRECTIVE_REPAIR,
        title: 'Nhập thiếu giờ chạy',
        actualRepairTimeHours: 1,
        operatingHoursAtFailure: 1800,
      });
      expect(clamped.timeBetweenFailuresHours).toBe(0);
    });

    it('ghi log PREVENTIVE_MAINTENANCE: không tăng totalFailures và không gọi refreshReliabilityCache', async () => {
      const asset = makeAsset({
        status: AssetStatus.OPERATIONAL,
        operatingHours: 1200,
        totalFailures: 2,
        totalRepairTimeHours: 5,
      });
      txAssetRepo.findOne.mockResolvedValue(asset);

      const saved = await service.createHistoryLog({
        assetId,
        eventType: MaintenanceEventType.PREVENTIVE_MAINTENANCE,
        title: 'Bảo dưỡng định kỳ 500 giờ',
        actualRepairTimeHours: 1,
        downtimeHours: 1,
      });

      expect(saved.isFailureCounted).toBe(false);
      expect(saved.timeBetweenFailuresHours).toBeNull();
      expect(asset.totalFailures).toBe(2);
      expect(asset.totalRepairTimeHours).toBe(5);
      expect(txAssetRepo.save).not.toHaveBeenCalled();
      expect(mockManager.query).not.toHaveBeenCalled();
    });
  });

  describe('recordEventHistory (Domain Events & Cập nhật cached_mttr_hours / cached_mtbf_hours)', () => {
    it('ném NotFoundException khi thiết bị không tồn tại', async () => {
      mockManager.findOne.mockResolvedValue(null);

      await expect(
        service.recordEventHistory({
          assetId,
          eventType: MaintenanceEventType.PREVENTIVE_MAINTENANCE,
          title: 'Sự kiện bảo trì',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('ghi sự kiện bảo trì/thay phụ tùng: tự cộng totalCost, giữ nguyên statusBefore/statusAfter và không làm mới cache sự cố', async () => {
      const asset = makeAsset({
        status: AssetStatus.MAINTENANCE,
        operatingHours: 2400,
      });
      mockManager.findOne.mockResolvedValue(asset);

      const partsReplaced = [
        {
          partId: 'p-1',
          partCode: 'PART-001',
          partName: 'Vòng bi SKF',
          quantity: 2,
          unitPrice: 500000,
          totalPrice: 1000000,
        },
      ];

      const saved = await service.recordEventHistory({
        assetId,
        eventType: MaintenanceEventType.PART_REPLACEMENT,
        title: 'Thay thế vòng bi định kỳ',
        partsReplaced,
        costParts: 1000000,
        costLabor: 300000,
        performedById: userId,
      });

      expect(saved.statusBefore).toBe(AssetStatus.MAINTENANCE);
      expect(saved.statusAfter).toBe(AssetStatus.MAINTENANCE);
      expect(asset.status).toBe(AssetStatus.MAINTENANCE);
      expect(saved.totalCost).toBe(1300000);
      expect(saved.operatingHoursAtFailure).toBe(2400);
      expect(saved.isFailureCounted).toBe(false);
      expect(saved.partsReplaced).toEqual(partsReplaced);
      expect(mockManager.save).toHaveBeenCalledWith(AssetHistory, expect.any(Object));
      expect(mockManager.query).not.toHaveBeenCalled();
    });

    it('ghi sự kiện BREAKDOWN hoặc isFailureCounted=true: giữ nguyên status và tính lại cached_mttr_hours, cached_mtbf_hours chính xác', async () => {
      const asset = makeAsset({
        status: AssetStatus.DOWN,
        operatingHours: 1200,
        totalFailures: 0,
        totalRepairTimeHours: 0,
        cachedMttrHours: 0,
        cachedMtbfHours: 0,
      });
      const persistedFailures: AssetHistory[] = [];

      mockManager.findOne.mockResolvedValue(asset);
      mockManager.save.mockImplementation((_entity: any, record: any) => {
        const saved = { id: `evt-${persistedFailures.length + 1}`, ...record };
        if (saved.isFailureCounted) {
          persistedFailures.push(saved);
        }
        return Promise.resolve(saved);
      });

      // Mô phỏng chính xác câu SQL refreshReliabilityCache cập nhật cached_mttr_hours & cached_mtbf_hours
      mockManager.query.mockImplementation(async (sql: string, params: any[]) => {
        expect(sql).toContain('UPDATE assets');
        expect(sql).toContain('cached_mttr_hours');
        expect(sql).toContain('cached_mtbf_hours');
        expect(params).toEqual([assetId]);

        const failures = persistedFailures.length;
        const repair = persistedFailures.reduce(
          (sum, item) => sum + Number(item.actualRepairTimeHours || 0),
          0,
        );
        asset.totalFailures = failures;
        asset.totalRepairTimeHours = repair;
        asset.cachedMttrHours = failures > 0 ? repair / failures : 0;
        asset.cachedMtbfHours =
          failures > 0 ? Number(asset.operatingHours) / failures : 0;
        return [];
      });

      // Sự cố #1: BREAKDOWN (mặc định isFailureCounted = true), sửa 2h -> MTTR=2, MTBF=1200
      const first = await service.recordEventHistory({
        assetId,
        eventType: MaintenanceEventType.BREAKDOWN,
        title: 'Dừng máy do cháy biến tần',
        actualRepairTimeHours: 2,
        downtimeHours: 3,
        operatingHoursAtFailure: 600,
      });

      expect(first.isFailureCounted).toBe(true);
      expect(first.statusBefore).toBe(AssetStatus.DOWN);
      expect(first.statusAfter).toBe(AssetStatus.DOWN);
      expect(asset.totalFailures).toBe(1);
      expect(asset.cachedMttrHours).toBe(2);
      expect(asset.cachedMtbfHours).toBe(1200);

      // Sự cố #2: CORRECTIVE_REPAIR với isFailureCounted = true, sửa 4h -> tổng 6h / 2 = MTTR 3h, MTBF = 1200 / 2 = 600h
      const second = await service.recordEventHistory({
        assetId,
        eventType: MaintenanceEventType.CORRECTIVE_REPAIR,
        title: 'Khắc phục lỗi van điện từ',
        actualRepairTimeHours: 4,
        downtimeHours: 5,
        isFailureCounted: true,
      });

      expect(second.isFailureCounted).toBe(true);
      expect(mockManager.query).toHaveBeenCalledTimes(2);
      expect(asset.totalFailures).toBe(2);
      expect(asset.totalRepairTimeHours).toBe(6);
      expect(asset.cachedMttrHours).toBe(3);
      expect(asset.cachedMtbfHours).toBe(600);
    });
  });

  describe('calculateMetricsForAsset', () => {
    it('ném NotFoundException nếu thiết bị không tồn tại', async () => {
      assetRepo.findOne.mockResolvedValue(null);

      await expect(service.calculateMetricsForAsset(assetId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('tính chính xác MTTR, MTBF, Availability và failureHistorySummary khi có sự cố', async () => {
      assetRepo.findOne.mockResolvedValue(
        makeAsset({ operatingHours: 1200 }),
      );
      historyRepo.find.mockResolvedValue([
        makeHistory({
          id: 'h-1',
          actualRepairTimeHours: 2.5,
          downtimeHours: 3.25,
          operatingHoursAtFailure: 500,
          timeBetweenFailuresHours: 500,
        }),
        makeHistory({
          id: 'h-2',
          actualRepairTimeHours: 3.5,
          downtimeHours: 4.75,
          operatingHoursAtFailure: 1200,
          timeBetweenFailuresHours: null,
        }),
      ]);

      const metrics = await service.calculateMetricsForAsset(assetId);

      // 2 sự cố, tổng sửa = 6h, tổng giờ chạy = 1200h -> MTTR = 3h, MTBF = 600h, Availability = 600/603*100 = 99.5%
      expect(metrics.totalFailures).toBe(2);
      expect(metrics.totalRepairTimeHours).toBe(6);
      expect(metrics.totalDowntimeHours).toBe(8);
      expect(metrics.mttrHours).toBe(3);
      expect(metrics.mtbfHours).toBe(600);
      expect(metrics.availabilityPercentage).toBe(99.5);
      expect(metrics.quality).toBe('CALCULATED');
      expect(metrics.failureHistorySummary).toHaveLength(2);
      expect(metrics.failureHistorySummary[0].timeBetweenFailuresHours).toBe(500);
      expect(metrics.failureHistorySummary[1].timeBetweenFailuresHours).toBeNull();
    });

    it('trả về null cho MTTR/MTBF/Availability và quality = NO_FAILURES khi chưa có sự cố nào', async () => {
      assetRepo.findOne.mockResolvedValue(makeAsset({ operatingHours: 800 }));
      historyRepo.find.mockResolvedValue([]);

      const metrics = await service.calculateMetricsForAsset(assetId);

      expect(metrics.totalFailures).toBe(0);
      expect(metrics.totalRepairTimeHours).toBe(0);
      expect(metrics.totalDowntimeHours).toBe(0);
      expect(metrics.mttrHours).toBeNull();
      expect(metrics.mtbfHours).toBeNull();
      expect(metrics.availabilityPercentage).toBeNull();
      expect(metrics.quality).toBe('NO_FAILURES');
      expect(metrics.failureHistorySummary).toEqual([]);
    });
  });

  describe('calculateAllAssetsReliability', () => {
    it('tổng hợp độ tin cậy cho nhiều thiết bị, lọc theo locationId và chọn lastFailureDate mới nhất', async () => {
      const olderDate = new Date('2026-11-10T08:00:00.000Z');
      const newerDate = new Date('2026-12-01T09:00:00.000Z');

      const assetWithFailures = makeAsset({
        id: assetId,
        assetCode: 'AST-001',
        operatingHours: 1000,
        location: { id: locationId, name: 'Phân xưởng CNC' } as any,
        historyLogs: [
          makeHistory({
            actualRepairTimeHours: 1.5,
            downtimeHours: 2,
            breakdownTime: olderDate,
            createdAt: olderDate,
          }),
          makeHistory({
            actualRepairTimeHours: 2.5,
            downtimeHours: 3,
            breakdownTime: newerDate,
            createdAt: newerDate,
          }),
        ],
      });

      const assetWithoutFailures = makeAsset({
        id: 'a0000000-0000-4000-8000-000000000002',
        assetCode: 'AST-002',
        operatingHours: 500,
        location: null as any,
        historyLogs: [],
      });

      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest
          .fn()
          .mockResolvedValue([assetWithFailures, assetWithoutFailures]),
      };
      assetRepo.createQueryBuilder.mockReturnValue(qb);

      const report = await service.calculateAllAssetsReliability(locationId);

      expect(qb.andWhere).toHaveBeenCalledWith('asset.locationId = :locationId', {
        locationId,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('asset.assetCode', 'ASC');
      expect(report).toHaveLength(2);

      // AST-001: 2 failures, repair = 4h -> MTTR = 2h, MTBF = 500h, Availability = 500/502*100 = 99.6%
      expect(report[0].assetCode).toBe('AST-001');
      expect(report[0].locationName).toBe('Phân xưởng CNC');
      expect(report[0].totalFailures).toBe(2);
      expect(report[0].mttrHours).toBe(2);
      expect(report[0].mtbfHours).toBe(500);
      expect(report[0].availabilityPercentage).toBe(99.6);
      expect(report[0].lastFailureDate).toEqual(newerDate);

      // AST-002: 0 failures, no location
      expect(report[1].assetCode).toBe('AST-002');
      expect(report[1].locationName).toBeNull();
      expect(report[1].mttrHours).toBeNull();
      expect(report[1].mtbfHours).toBeNull();
      expect(report[1].quality).toBe('NO_FAILURES');
      expect(report[1].lastFailureDate).toBeNull();
    });
  });
});
