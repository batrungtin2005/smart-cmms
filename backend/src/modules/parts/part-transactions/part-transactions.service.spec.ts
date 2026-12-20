import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PartTransactionsService } from './part-transactions.service';
import { Part } from '../entities/part.entity';
import {
  PartTransaction,
  TransactionType,
} from '../entities/part-transaction.entity';

describe('PartTransactionsService (Unit Tests)', () => {
  let service: PartTransactionsService;
  let txRepo: any;
  let partRepo: any;
  let dataSource: any;
  let queryRunner: any;

  const partId = 'b0000000-0000-0000-0000-000000000001';
  const workOrderId = 'c0000000-0000-4000-8000-000000000001';
  const userId = 'd0000000-0000-4000-8000-000000000001';
  const txId = 'e0000000-0000-4000-8000-000000000001';

  const makePart = (overrides: Partial<Part> = {}): Part =>
    ({
      id: partId,
      partCode: 'PART-001',
      name: 'Vòng bi cầu đỡ SKF 6205-2RSH',
      category: 'Vòng bi',
      unit: 'Cái',
      unitPrice: 125000,
      currentStock: 20,
      minimumStock: 5,
      maximumStock: 200,
      shelfLocation: 'Kệ A1-T1-01',
      supplierInfo: 'SKF Vietnam',
      isActive: true,
      ...overrides,
    }) as Part;

  const createMockQueryRunner = () => ({
    connect: jest.fn().mockResolvedValue(undefined),
    startTransaction: jest.fn().mockResolvedValue(undefined),
    commitTransaction: jest.fn().mockResolvedValue(undefined),
    rollbackTransaction: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
    manager: {
      findOne: jest.fn(),
      create: jest.fn((_entity: any, data: any) => ({ ...data })),
      save: jest.fn((entity: any) =>
        Promise.resolve(entity.id ? entity : { id: txId, ...entity }),
      ),
    },
  });

  beforeEach(() => {
    txRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    partRepo = {
      findOne: jest.fn(),
    };

    queryRunner = createMockQueryRunner();
    dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    };

    service = new PartTransactionsService(txRepo, partRepo, dataSource);
  });

  describe('importStock (Nhập kho đầu vào)', () => {
    it('khóa pessimistic_write, tăng tồn kho, cập nhật giá vốn/NCC, ghi log IMPORT và commit thành công', async () => {
      const part = makePart({ currentStock: 3, minimumStock: 5, unitPrice: 120000 });
      queryRunner.manager.findOne.mockResolvedValue(part);

      const res = await service.importStock({
        partId,
        quantity: 10,
        unitPrice: 135000,
        supplierInfo: 'SKF Authorized Distributor VN',
        referenceCode: 'PNK-2026-0099',
        performedById: userId,
        notes: 'Nhập bổ sung quý 4',
      });

      expect(queryRunner.connect).toHaveBeenCalledTimes(1);
      expect(queryRunner.startTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.manager.findOne).toHaveBeenCalledWith(Part, {
        where: { id: partId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });

      expect(part.currentStock).toBe(13);
      expect(part.unitPrice).toBe(135000);
      expect(part.supplierInfo).toBe('SKF Authorized Distributor VN');
      expect(queryRunner.manager.create).toHaveBeenCalledWith(
        PartTransaction,
        expect.objectContaining({
          partId,
          workOrderId: null,
          transactionType: TransactionType.IMPORT,
          quantity: 10,
          stockBefore: 3,
          stockAfter: 13,
          unitPrice: 135000,
          referenceCode: 'PNK-2026-0099',
          performedById: userId,
          notes: 'Nhập bổ sung quý 4',
        }),
      );

      expect(queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.rollbackTransaction).not.toHaveBeenCalled();
      expect(queryRunner.release).toHaveBeenCalledTimes(1);

      expect(res.success).toBe(true);
      expect(res.part.stockBefore).toBe(3);
      expect(res.part.stockAfter).toBe(13);
      expect(res.part.quantityOnHand).toBe(13);
      expect(res.part.isLowStock).toBe(false);
    });

    it('tự sinh mã PNK-... và giữ nguyên giá vốn cũ khi không truyền unitPrice/referenceCode/notes', async () => {
      const part = makePart({ currentStock: 2, minimumStock: 10, unitPrice: 125000 });
      queryRunner.manager.findOne.mockResolvedValue(part);

      const res = await service.importStock({
        partId,
        quantity: 5,
      });

      expect(part.unitPrice).toBe(125000);
      expect(res.part.stockAfter).toBe(7);
      expect(res.part.isLowStock).toBe(true);
      expect(queryRunner.manager.create).toHaveBeenCalledWith(
        PartTransaction,
        expect.objectContaining({
          unitPrice: 125000,
          referenceCode: expect.stringMatching(/^PNK-/),
          performedById: null,
          notes: expect.stringContaining('Nhập kho 5 Cái (Trước: 2, Sau: 7)'),
        }),
      );
    });

    it('ném NotFoundException, rollback và release queryRunner khi không tìm thấy phụ tùng', async () => {
      queryRunner.manager.findOne.mockResolvedValue(null);

      await expect(
        service.importStock({ partId, quantity: 5 }),
      ).rejects.toThrow(NotFoundException);

      expect(queryRunner.manager.save).not.toHaveBeenCalled();
      expect(queryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('rollback và release queryRunner khi phát sinh lỗi DB trong lúc lưu giao dịch', async () => {
      queryRunner.manager.findOne.mockResolvedValue(makePart());
      queryRunner.manager.save
        .mockResolvedValueOnce(makePart())
        .mockRejectedValueOnce(new Error('DB write timeout'));

      await expect(
        service.importStock({ partId, quantity: 3 }),
      ).rejects.toThrow('DB write timeout');

      expect(queryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('exportStockForProduction (Xuất kho, Xuất Work Order & Khóa chống âm kho)', () => {
    it('xuất kho cho Lệnh sản xuất thành công với khóa pessimistic_write và cảnh báo lowStock', async () => {
      const part = makePart({ currentStock: 8, minimumStock: 5 });
      queryRunner.manager.findOne.mockResolvedValue(part);

      const res = await service.exportStockForProduction({
        partId,
        quantity: 4,
        productionOrderCode: 'LSX-2026-001',
        reason: 'Xuất chuyền cán nguội',
        notes: 'Kiểm tra đủ quy cách',
        performedById: userId,
      });

      expect(queryRunner.manager.findOne).toHaveBeenCalledWith(Part, {
        where: { id: partId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      expect(part.currentStock).toBe(4);
      expect(queryRunner.manager.create).toHaveBeenCalledWith(
        PartTransaction,
        expect.objectContaining({
          partId,
          workOrderId: null,
          transactionType: TransactionType.EXPORT,
          quantity: 4,
          stockBefore: 8,
          stockAfter: 4,
          referenceCode: 'LSX-2026-001',
          notes: 'Xuất chuyền cán nguội - Ghi chú: Kiểm tra đủ quy cách',
        }),
      );
      expect(queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);

      expect(res.part.stockBefore).toBe(8);
      expect(res.part.stockAfter).toBe(4);
      expect(res.part.isLowStock).toBe(true);
      expect(res.part.isOutOfStock).toBe(false);
    });

    it('xuất kho gắn Work Order: tự sinh mã WO-... và ghi nhận đúng workOrderId, kể cả khi xuất hết tồn cuối (= 0)', async () => {
      const part = makePart({ currentStock: 2, minimumStock: 5 });
      queryRunner.manager.findOne.mockResolvedValue(part);

      const res = await service.exportStockForProduction({
        partId,
        quantity: 2,
        workOrderId,
        performedById: userId,
      });

      expect(part.currentStock).toBe(0);
      expect(queryRunner.manager.create).toHaveBeenCalledWith(
        PartTransaction,
        expect.objectContaining({
          workOrderId,
          transactionType: TransactionType.EXPORT,
          quantity: 2,
          stockBefore: 2,
          stockAfter: 0,
          referenceCode: 'WO-C0000000',
          notes: 'Xuất kho phục vụ sửa chữa / bảo trì',
        }),
      );
      expect(res.part.stockAfter).toBe(0);
      expect(res.part.isLowStock).toBe(true);
      expect(res.part.isOutOfStock).toBe(true);
      expect(queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
    });

    it('khóa giao dịch chống âm kho: ném BadRequestException và rollback khi yêu cầu xuất > tồn kho hiện tại', async () => {
      const part = makePart({ currentStock: 3 });
      queryRunner.manager.findOne.mockResolvedValue(part);

      await expect(
        service.exportStockForProduction({
          partId,
          quantity: 5,
          workOrderId,
        }),
      ).rejects.toThrow(BadRequestException);

      // Đảm bảo tồn kho không bị trừ, không lưu DB và luôn rollback + release
      expect(part.currentStock).toBe(3);
      expect(queryRunner.manager.save).not.toHaveBeenCalled();
      expect(queryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
    });

    it('mô phỏng 2 giao dịch xuất đồng thời cho chiếc phụ tùng cuối cùng: chỉ 1 giao dịch thành công, tồn kho = 0 không bao giờ âm', async () => {
      const sharedPart = makePart({ currentStock: 1, minimumStock: 5 });
      let lockQueue = Promise.resolve();

      const buildSerializedRunner = () => {
        let releaseLock!: () => void;
        const runner = createMockQueryRunner();

        runner.manager.findOne.mockImplementation(async () => {
          const prev = lockQueue;
          lockQueue = new Promise<void>((resolve) => {
            releaseLock = resolve;
          });
          await prev;
          return sharedPart;
        });

        runner.commitTransaction.mockImplementation(async () => {
          releaseLock?.();
        });
        runner.rollbackTransaction.mockImplementation(async () => {
          releaseLock?.();
        });

        return runner;
      };

      const runner1 = buildSerializedRunner();
      const runner2 = buildSerializedRunner();
      dataSource.createQueryRunner
        .mockReturnValueOnce(runner1)
        .mockReturnValueOnce(runner2);

      const results = await Promise.allSettled([
        service.exportStockForProduction({ partId, quantity: 1, workOrderId }),
        service.exportStockForProduction({ partId, quantity: 1, workOrderId }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        BadRequestException,
      );
      expect(sharedPart.currentStock).toBe(0);
      expect(runner1.commitTransaction).toHaveBeenCalledTimes(1);
      expect(runner2.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(runner1.release).toHaveBeenCalledTimes(1);
      expect(runner2.release).toHaveBeenCalledTimes(1);
    });

    it('ném NotFoundException và rollback khi xuất phụ tùng không tồn tại', async () => {
      queryRunner.manager.findOne.mockResolvedValue(null);

      await expect(
        service.exportStockForProduction({ partId, quantity: 1 }),
      ).rejects.toThrow(NotFoundException);

      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('findAll (Lịch sử giao dịch kho)', () => {
    it('áp dụng đầy đủ bộ lọc partId, workOrderId, transactionType, search, startDate/endDate và phân trang', async () => {
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[{ id: txId }], 15]),
      };
      txRepo.createQueryBuilder.mockReturnValue(qb);

      const res = await service.findAll({
        page: 2,
        limit: 5,
        partId,
        workOrderId,
        transactionType: TransactionType.EXPORT,
        search: 'WO-',
        startDate: '2026-11-01',
        endDate: '2026-12-31',
      });

      expect(qb.andWhere).toHaveBeenCalledWith('tx.partId = :partId', { partId });
      expect(qb.andWhere).toHaveBeenCalledWith('tx.workOrderId = :workOrderId', {
        workOrderId,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('tx.transactionType = :txType', {
        txType: TransactionType.EXPORT,
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('tx.referenceCode ILIKE :search'),
        { search: '%WO-%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('tx.createdAt >= :startDate', {
        startDate: new Date('2026-11-01'),
      });
      expect(qb.andWhere).toHaveBeenCalledWith('tx.createdAt <= :endDate', {
        endDate: new Date('2026-12-31'),
      });
      expect(qb.orderBy).toHaveBeenCalledWith('tx.createdAt', 'DESC');
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);

      expect(res.success).toBe(true);
      expect(res.data).toEqual([{ id: txId }]);
      expect(res.meta).toEqual({
        total: 15,
        page: 2,
        limit: 5,
        totalPages: 3,
      });
    });
  });

  describe('findByWorkOrder (Thống kê vật tư xuất cho Work Order)', () => {
    it('tổng hợp danh sách phụ tùng đã xuất và tổng chi phí vật tư chính xác', async () => {
      const createdAt = new Date('2026-12-10T09:00:00.000Z');
      txRepo.find.mockResolvedValue([
        {
          id: 'tx-1',
          partId,
          quantity: 2,
          unitPrice: 125000,
          referenceCode: 'WO-C0000000',
          notes: 'Thay vòng bi trục chính',
          createdAt,
          part: { partCode: 'PART-001', name: 'Vòng bi SKF', unit: 'Cái' },
          performedBy: { fullName: 'Nguyễn Văn Thủ Kho' },
        },
        {
          id: 'tx-2',
          partId: 'b0000000-0000-0000-0000-000000000002',
          quantity: 1,
          unitPrice: 480000,
          referenceCode: 'WO-C0000000',
          notes: 'Thay vòng bi chặn',
          createdAt,
          part: { partCode: 'PART-002', name: 'Vòng bi chặn SKF', unit: 'Cái' },
          performedBy: null,
        },
      ]);

      const res = await service.findByWorkOrder(workOrderId);

      expect(txRepo.find).toHaveBeenCalledWith({
        where: { workOrderId, transactionType: TransactionType.EXPORT },
        relations: ['part', 'performedBy'],
        order: { createdAt: 'DESC' },
      });
      expect(res.success).toBe(true);
      expect(res.count).toBe(2);
      expect(res.totalCostParts).toBe(730000);
      expect(res.items[0].totalPrice).toBe(250000);
      expect(res.items[0].performedBy).toBe('Nguyễn Văn Thủ Kho');
      expect(res.items[1].totalPrice).toBe(480000);
      expect(res.items[1].performedBy).toBeNull();
    });

    it('trả về danh sách rỗng và tổng chi phí = 0 khi Work Order chưa xuất vật tư', async () => {
      txRepo.find.mockResolvedValue([]);

      const res = await service.findByWorkOrder(workOrderId);

      expect(res.count).toBe(0);
      expect(res.totalCostParts).toBe(0);
      expect(res.items).toEqual([]);
    });
  });

  describe('findOne (Chi tiết giao dịch kho)', () => {
    it('trả về chi tiết giao dịch khi tồn tại', async () => {
      const tx = { id: txId, transactionType: TransactionType.IMPORT };
      txRepo.findOne.mockResolvedValue(tx);

      const res = await service.findOne(txId);

      expect(txRepo.findOne).toHaveBeenCalledWith({
        where: { id: txId },
        relations: ['part', 'performedBy'],
      });
      expect(res).toEqual({ success: true, data: tx });
    });

    it('ném NotFoundException khi không tìm thấy giao dịch', async () => {
      txRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne(txId)).rejects.toThrow(NotFoundException);
    });
  });
});
