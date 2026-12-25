import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { AssetsService } from './assets.service';
import { Asset, AssetCriticality, AssetStatus } from './entities/asset.entity';
import { CreateAssetDto, QueryAssetDto, UpdateAssetDto } from './dto/create-asset.dto';
import { QrCodeUtil } from '../../common/utils/qr-code.util';

describe('AssetsService (Unit Tests)', () => {
  let service: AssetsService;
  let assetRepo: any;
  let historyRepo: any;
  let redisService: any;
  let mockManager: any;

  const mockAsset: Partial<Asset> = {
    id: 'a0000000-0000-0000-0000-000000000001',
    assetCode: 'AST-001',
    name: 'Máy Phay CNC 5 Trục Makino',
    category: 'Gia công CNC',
    manufacturer: 'Makino',
    model: 'D500-5X',
    serialNumber: 'SN-MAK-2023-0001',
    status: AssetStatus.OPERATIONAL,
    criticality: AssetCriticality.CRITICAL,
    operatingHours: 2500,
    totalFailures: 2,
    totalRepairTimeHours: 4.5,
    cachedMttrHours: 2.25,
    cachedMtbfHours: 1250,
    isActive: true,
    specifications: { power_kw: 25, voltage_v: 380 },
  };

  const validationPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  beforeEach(() => {
    mockManager = {
      findOne: jest.fn(),
      findOneByOrFail: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      getRepository: jest.fn().mockReturnValue({
        createQueryBuilder: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getExists: jest.fn().mockResolvedValue(false),
        }),
      }),
    };

    assetRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(),
      manager: {
        transaction: jest.fn((cb: any) => cb(mockManager)),
      },
    };

    historyRepo = {
      find: jest.fn(),
    };

    redisService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
      delByPattern: jest.fn().mockResolvedValue(undefined),
    };

    service = new AssetsService(assetRepo, historyRepo, redisService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('DTO Validation Rules', () => {
    it('chấp nhận input hợp lệ khi tạo Asset', async () => {
      const validDto = {
        assetCode: 'AST-999',
        name: 'Máy Tiện CNC Doosan',
        category: 'Gia công CNC',
        status: AssetStatus.OPERATIONAL,
        criticality: AssetCriticality.HIGH,
      };
      const result = await validationPipe.transform(validDto, {
        type: 'body',
        metatype: CreateAssetDto,
      });
      expect(result.assetCode).toBe('AST-999');
      expect(result.name).toBe('Máy Tiện CNC Doosan');
    });

    it('từ chối tạo Asset khi thiếu các trường bắt buộc', async () => {
      const invalidDto = { name: 'Máy Thiếu Mã' };
      await expect(
        validationPipe.transform(invalidDto, {
          type: 'body',
          metatype: CreateAssetDto,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('từ chối query phân trang không hợp lệ', async () => {
      await expect(
        validationPipe.transform(
          { page: '0', limit: '10' },
          { type: 'query', metatype: QueryAssetDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        validationPipe.transform(
          { page: '1', limit: '501' },
          { type: 'query', metatype: QueryAssetDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('chấp nhận locationId seed Zentech và chuẩn hóa status=ALL, chuỗi rỗng trên QueryAssetDto', async () => {
      const result = await validationPipe.transform(
        {
          page: '1',
          limit: '10',
          search: '  AST-001  ',
          status: 'ALL',
          criticality: '',
          category: 'all',
          locationId: 'a0000000-0000-0000-0000-000000000001',
          includeChildLocations: 'false',
          sortBy: 'operatingHours',
          sortOrder: 'desc',
        },
        { type: 'query', metatype: QueryAssetDto },
      );

      expect(result.search).toBe('AST-001');
      expect(result.status).toBeUndefined();
      expect(result.criticality).toBeUndefined();
      expect(result.category).toBeUndefined();
      expect(result.locationId).toBe('a0000000-0000-0000-0000-000000000001');
      expect(result.includeChildLocations).toBe(false);
      expect(result.sortBy).toBe('operatingHours');
      expect(result.sortOrder).toBe('DESC');
    });

    it('từ chối locationId sai định dạng UUID trên QueryAssetDto', async () => {
      await expect(
        validationPipe.transform(
          { locationId: 'khong-phai-uuid' },
          { type: 'query', metatype: QueryAssetDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('chuẩn hóa input form Web trên CreateAssetDto: trim chuỗi, bỏ chuỗi rỗng cho ngày/số/enum và chặn khoảng trắng rỗng', async () => {
      const result = await validationPipe.transform(
        {
          assetCode: '  AST-888  ',
          name: '  Máy Cắt Laser  ',
          category: '  Gia công CNC  ',
          locationId: 'a0000000-0000-0000-0000-000000000002',
          manufacturer: '   ',
          installDate: '',
          warrantyExpiryDate: '2028-12-31',
          operatingHours: '',
          status: '',
        },
        { type: 'body', metatype: CreateAssetDto },
      );

      expect(result.assetCode).toBe('AST-888');
      expect(result.name).toBe('Máy Cắt Laser');
      expect(result.category).toBe('Gia công CNC');
      expect(result.locationId).toBe('a0000000-0000-0000-0000-000000000002');
      expect(result.manufacturer).toBeUndefined();
      expect(result.installDate).toBeUndefined();
      expect(result.warrantyExpiryDate).toBeInstanceOf(Date);
      expect(result.operatingHours).toBeUndefined();
      expect(result.status).toBeUndefined();

      await expect(
        validationPipe.transform(
          { assetCode: '   ', name: 'Máy Test', category: 'CNC' },
          { type: 'body', metatype: CreateAssetDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        validationPipe.transform(
          {
            assetCode: 'AST-889',
            name: 'Máy Test',
            category: 'CNC',
            installDate: 'ngay-khong-hop-le',
          },
          { type: 'body', metatype: CreateAssetDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('chấp nhận installDate và bỏ qua operatingHours chuỗi rỗng trên UpdateAssetDto', async () => {
      const result = await validationPipe.transform(
        {
          name: '  Máy CNC Nâng Cấp  ',
          installDate: '2026-06-01',
          operatingHours: '',
        },
        { type: 'body', metatype: UpdateAssetDto },
      );

      expect(result.name).toBe('Máy CNC Nâng Cấp');
      expect(result.installDate).toBeInstanceOf(Date);
      expect(result.operatingHours).toBeUndefined();
    });
  });

  describe('create()', () => {
    it('ném lỗi ConflictException nếu assetCode đã tồn tại', async () => {
      assetRepo.findOne.mockResolvedValue(mockAsset);
      await expect(
        service.create({
          assetCode: 'AST-001',
          name: 'Máy Phay Mới',
          category: 'CNC',
        } as CreateAssetDto),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('tạo mới thành công và xóa cache khi assetCode chưa tồn tại', async () => {
      assetRepo.findOne.mockResolvedValue(null);
      assetRepo.create.mockReturnValue(mockAsset);
      assetRepo.save.mockResolvedValue(mockAsset);

      const result = await service.create({
        assetCode: 'AST-001',
        name: 'Máy Phay CNC 5 Trục Makino',
        category: 'Gia công CNC',
      } as CreateAssetDto);

      expect(result).toEqual(mockAsset);
      expect(assetRepo.save).toHaveBeenCalled();
      expect(redisService.delByPattern).toHaveBeenCalledWith('assets:*');
    });
  });

  describe('findOne()', () => {
    it('trả về chi tiết tài sản nếu tìm thấy', async () => {
      assetRepo.findOne.mockResolvedValue(mockAsset);
      const result = await service.findOne(mockAsset.id as string);
      expect(result).toEqual(mockAsset);
    });

    it('ném lỗi NotFoundException nếu không tìm thấy ID', async () => {
      assetRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('invalid-uuid')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findAll()', () => {
    it('trả về danh sách từ PostgreSQL khi Cache Miss', async () => {
      const qb: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockAsset], 1]),
      };
      assetRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findAll({ page: 1, limit: 10 });
      expect(result.data).toEqual([mockAsset]);
      expect(result.meta.total).toBe(1);
      expect(redisService.set).toHaveBeenCalled();
    });

    it('trả về dữ liệu từ Redis Cache khi Cache Hit', async () => {
      const cached = {
        data: [mockAsset],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      };
      redisService.get.mockResolvedValue(cached);

      const result = await service.findAll({ page: 1, limit: 10 });
      expect(result.data).toEqual([mockAsset]);
      expect(result.meta.fromCache).toBe(true);
      expect(assetRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('lọc locationId bao gồm nhánh vị trí con mặc định, hỗ trợ sắp xếp và trả hasNextPage/hasPrevPage', async () => {
      const qb: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockAsset], 25]),
      };
      assetRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findAll({
        page: 2,
        limit: 10,
        locationId: 'a0000000-0000-0000-0000-000000000001',
        sortBy: 'operatingHours',
        sortOrder: 'DESC',
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('WITH RECURSIVE loc_tree'),
        { locationId: 'a0000000-0000-0000-0000-000000000001' },
      );
      expect(qb.orderBy).toHaveBeenCalledWith('asset.operatingHours', 'DESC');
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(result.meta.totalPages).toBe(3);
      expect(result.meta.hasNextPage).toBe(true);
      expect(result.meta.hasPrevPage).toBe(true);
    });

    it('lọc chính xác locationId khi includeChildLocations = false', async () => {
      const qb: any = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[mockAsset], 1]),
      };
      assetRepo.createQueryBuilder.mockReturnValue(qb);

      await service.findAll({
        page: 1,
        limit: 10,
        locationId: 'a0000000-0000-0000-0000-000000000002',
        includeChildLocations: false,
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        'asset.locationId = :locationId',
        { locationId: 'a0000000-0000-0000-0000-000000000002' },
      );
    });
  });

  describe('update()', () => {
    it('cập nhật thành công thông tin thiết bị', async () => {
      mockManager.findOne.mockResolvedValue({ ...mockAsset });
      mockManager.findOneByOrFail.mockResolvedValue({ ...mockAsset, name: 'Máy Phay Đã Nâng Cấp Trục Z' });

      const updated = await service.update(mockAsset.id as string, {
        name: 'Máy Phay Đã Nâng Cấp Trục Z',
      } as UpdateAssetDto);

      expect(updated.name).toBe('Máy Phay Đã Nâng Cấp Trục Z');
      expect(redisService.delByPattern).toHaveBeenCalledWith('assets:*');
    });

    it('ném lỗi NotFoundException khi cập nhật thiết bị không tồn tại', async () => {
      mockManager.findOne.mockResolvedValue(null);
      await expect(
        service.update('non-existing', { name: 'Test' } as UpdateAssetDto),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove() (Soft Delete)', () => {
    it('đánh dấu isActive = false khi xóa mềm tài sản', async () => {
      const assetToSoftDelete = { ...mockAsset, isActive: true };
      assetRepo.findOne.mockResolvedValue(assetToSoftDelete);
      assetRepo.save.mockImplementation((entity: any) => Promise.resolve(entity));

      const res = await service.remove(mockAsset.id as string);
      expect(res.success).toBe(true);
      expect(assetRepo.update).toHaveBeenCalledWith(mockAsset.id, { isActive: false });
      expect(redisService.delByPattern).toHaveBeenCalledWith('assets:*');
    });
  });

  describe('getOverview()', () => {
    it('tính toán chính xác các chỉ số KPI: tổng máy, breakdown trạng thái và độ tin cậy', async () => {
      const assetsList = [
        { ...mockAsset, status: AssetStatus.OPERATIONAL, criticality: AssetCriticality.CRITICAL, totalFailures: 1, cachedMttrHours: 2, cachedMtbfHours: 1000 },
        { ...mockAsset, id: 'a2', status: AssetStatus.OPERATIONAL, criticality: AssetCriticality.HIGH, totalFailures: 0, cachedMttrHours: 0, cachedMtbfHours: 2000 },
        { ...mockAsset, id: 'a3', status: AssetStatus.MAINTENANCE, criticality: AssetCriticality.MEDIUM, totalFailures: 2, cachedMttrHours: 3, cachedMtbfHours: 500 },
        { ...mockAsset, id: 'a4', status: AssetStatus.DOWN, criticality: AssetCriticality.CRITICAL, totalFailures: 1, cachedMttrHours: 4, cachedMtbfHours: 800 },
      ];
      assetRepo.find.mockResolvedValue(assetsList);

      const overview = await service.getOverview();
      expect(overview.totalAssets).toBe(4);
      expect(overview.statusBreakdown.OPERATIONAL).toBe(2);
      expect(overview.statusBreakdown.MAINTENANCE).toBe(1);
      expect(overview.statusBreakdown.DOWN).toBe(1);
      expect(overview.criticalityBreakdown.CRITICAL).toBe(2);
      expect(overview.metrics.totalOperatingHours).toBeGreaterThan(0);
      expect(overview.metrics.avgMttrHours).toBeGreaterThan(0);
      expect(overview.metrics.avgMtbfHours).toBeGreaterThan(0);
    });
  });

  describe('getQrCodeData()', () => {
    it('sinh mã QR dạng Base64 DataURL thành công khi truyền UUID seed Zentech', async () => {
      jest
        .spyOn(QrCodeUtil, 'toDataURL')
        .mockResolvedValue('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA');
      const assetWithLocation = {
        ...mockAsset,
        installDate: new Date('2023-05-15T00:00:00.000Z'),
        location: { id: 'loc-1', code: 'LOC-01', name: 'Xưởng CNC 1' },
      };
      assetRepo.findOne.mockResolvedValue(assetWithLocation);

      const qrResult = await service.getQrCodeData(
        `  ${mockAsset.id as string}  `,
      );

      expect(assetRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockAsset.id, isActive: true },
        }),
      );
      expect(qrResult.success).toBe(true);
      expect(qrResult.assetId).toBe(mockAsset.id);
      expect(qrResult.assetCode).toBe(mockAsset.assetCode);
      expect(qrResult.locationName).toBe('Xưởng CNC 1');
      expect(qrResult.qrDataUrl).toContain('data:image/png;base64,');
      expect(JSON.parse(qrResult.qrRawContent)).toEqual({
        app: 'SMART_CMMS',
        assetCode: mockAsset.assetCode,
        assetId: mockAsset.id,
        name: mockAsset.name,
        v: '1.0',
      });
      expect(qrResult.printLabel).toEqual(
        expect.objectContaining({
          company: 'ZENTECH SMART CMMS',
          title: 'TEM ĐỊNH DANH THIẾT BỊ',
          assetCode: 'AST-001',
          location: 'Xưởng CNC 1',
          installDate: '2023-05-15',
          status: AssetStatus.OPERATIONAL,
        }),
      );
    });

    it('tra cứu theo assetCode viết thường kèm khoảng trắng và dùng giá trị mặc định khi thiếu trường tùy chọn', async () => {
      jest
        .spyOn(QrCodeUtil, 'toDataURL')
        .mockResolvedValue('data:image/png;base64,FALLBACK');
      const minimalAsset: Partial<Asset> = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        assetCode: 'AST-002',
        name: 'Máy Nén Khí Atlas',
        category: 'Khí nén',
        status: AssetStatus.MAINTENANCE,
        model: undefined,
        serialNumber: undefined,
        location: undefined,
        installDate: undefined,
        operatingHours: 0,
      };
      assetRepo.findOne.mockResolvedValue(minimalAsset);

      const qrResult = await service.getQrCodeData('  ast-002  ');

      expect(assetRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { assetCode: 'AST-002', isActive: true },
        }),
      );
      expect(qrResult.model).toBe('N/A');
      expect(qrResult.serialNumber).toBe('N/A');
      expect(qrResult.locationName).toBe('Chưa phân xưởng');
      expect(qrResult.printLabel.model).toBe('N/A');
      expect(qrResult.printLabel.serialNumber).toBe('N/A');
      expect(qrResult.printLabel.location).toBe('Chưa phân bổ');
      expect(qrResult.printLabel.installDate).toBe('N/A');
      expect(qrResult.printLabel.operatingHours).toBe('0 h');
    });

    it('ném BadRequestException khi idOrCode rỗng hoặc chỉ chứa khoảng trắng', async () => {
      await expect(service.getQrCodeData('   ')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        service.getQrCodeData(undefined as unknown as string),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(assetRepo.findOne).not.toHaveBeenCalled();
    });

    it('ném NotFoundException khi không tìm thấy thiết bị theo UUID hoặc mã code', async () => {
      assetRepo.findOne.mockResolvedValue(null);

      await expect(
        service.getQrCodeData('550e8400-e29b-41d4-a716-446655440099'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getQrCodeData('AST-999')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getQrBuffer()', () => {
    it('sinh Buffer ảnh PNG thành công cho cả UUID seed và assetCode', async () => {
      const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
      const toBufferSpy = jest
        .spyOn(QrCodeUtil, 'toBuffer')
        .mockResolvedValue(pngBuffer);
      assetRepo.findOne.mockResolvedValue(mockAsset);

      const byId = await service.getQrBuffer(mockAsset.id as string);
      expect(assetRepo.findOne).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: { id: mockAsset.id, isActive: true },
        }),
      );
      expect(byId).toEqual({ buffer: pngBuffer, assetCode: 'AST-001' });

      const byCode = await service.getQrBuffer('  ast-001 ');
      expect(assetRepo.findOne).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { assetCode: 'AST-001', isActive: true },
        }),
      );
      expect(byCode).toEqual({ buffer: pngBuffer, assetCode: 'AST-001' });
      expect(toBufferSpy).toHaveBeenCalledTimes(2);
    });

    it('ném BadRequestException khi idOrCode rỗng', async () => {
      await expect(service.getQrBuffer('')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('scanQrAndGetInspectionDetails()', () => {
    it('ném BadRequestException khi mã quét QR rỗng, chỉ có khoảng trắng hoặc undefined', async () => {
      await expect(
        service.scanQrAndGetInspectionDetails('   '),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.scanQrAndGetInspectionDetails(undefined as unknown as string),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(assetRepo.findOne).not.toHaveBeenCalled();
    });

    it('tra cứu thành công bằng UUID seed, assetCode viết thường, chuỗi JSON QR và URL QR', async () => {
      const scannedAsset = {
        ...mockAsset,
        location: {
          id: 'loc-child',
          code: 'LINE-01',
          name: 'Dây chuyền CNC 1',
          parent: { id: 'loc-parent', name: 'Nhà xưởng A' },
        },
        bomParts: [],
      };
      historyRepo.find.mockResolvedValue([]);

      // 1. UUID seed Zentech
      assetRepo.findOne.mockResolvedValueOnce(scannedAsset);
      const resBySeedUuid = await service.scanQrAndGetInspectionDetails(
        mockAsset.id as string,
      );
      expect(assetRepo.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: mockAsset.id, isActive: true },
        }),
      );
      expect(resBySeedUuid.success).toBe(true);
      expect(resBySeedUuid.asset.location).toEqual({
        id: 'loc-child',
        code: 'LINE-01',
        name: 'Dây chuyền CNC 1',
        factoryArea: 'Nhà xưởng A',
      });

      // 2. Mã assetCode viết thường kèm khoảng trắng
      assetRepo.findOne.mockResolvedValueOnce(scannedAsset);
      const resByCode =
        await service.scanQrAndGetInspectionDetails('  ast-001  ');
      expect(assetRepo.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { assetCode: 'AST-001', isActive: true },
        }),
      );
      expect(resByCode.asset.assetCode).toBe('AST-001');

      // 3. Chuỗi JSON QR (tìm theo assetId trước, fallback sang assetCode nếu đổi UUID sau re-seed)
      const qrJson = QrCodeUtil.formatAssetQrPayload({
        id: '550e8400-e29b-41d4-a716-446655440000',
        assetCode: 'AST-001',
        name: 'Máy Phay CNC 5 Trục Makino',
      });
      assetRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(scannedAsset);
      const resByJson = await service.scanQrAndGetInspectionDetails(qrJson);
      expect(assetRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            isActive: true,
          },
        }),
      );
      expect(assetRepo.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { assetCode: 'AST-001', isActive: true },
        }),
      );
      expect(resByJson.asset.assetCode).toBe('AST-001');

      // 4. Chuỗi URL QR từ seed (https://cmms.local/qr/AST-001) và từ create() (https://cmms.local/assets/code/ast-001/)
      assetRepo.findOne.mockResolvedValueOnce(scannedAsset);
      await service.scanQrAndGetInspectionDetails(
        'https://cmms.local/qr/AST-001',
      );
      expect(assetRepo.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { assetCode: 'AST-001', isActive: true },
        }),
      );

      assetRepo.findOne.mockResolvedValueOnce(scannedAsset);
      await service.scanQrAndGetInspectionDetails(
        'https://cmms.local/assets/code/ast-001/',
      );
      expect(assetRepo.findOne).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { assetCode: 'AST-001', isActive: true },
        }),
      );
    });

    it('ném NotFoundException khi không tìm thấy thiết bị (kể cả chuỗi JSON lỗi cú pháp)', async () => {
      assetRepo.findOne.mockResolvedValue(null);

      await expect(
        service.scanQrAndGetInspectionDetails('AST-NOT-FOUND'),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.scanQrAndGetInspectionDetails('{invalid-json-payload'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('đánh giá chính xác toàn bộ trạng thái định mức BOM (OVERDUE, DUE_SOON, GOOD, NO_INTERVAL), tồn kho và bỏ qua BOM lỗi part null', async () => {
      const repairDate1 = new Date('2026-10-01T10:00:00.000Z');
      const repairDate2 = new Date('2026-11-10T10:00:00.000Z');
      const assetWithBom = {
        ...mockAsset,
        operatingHours: 2500,
        status: AssetStatus.OPERATIONAL,
        location: {
          id: 'loc-root',
          code: 'FAC-1',
          name: 'Xưởng Cơ khí',
          parent: null,
        },
        bomParts: [
          {
            // OVERDUE: 2500 - 1900 = 600h >= 500h -> remaining -100; OUT_OF_STOCK (0)
            partId: 'part-overdue',
            standardQuantity: 2,
            installationPosition: 'Trục chính',
            isCritical: true,
            replacementIntervalHours: 500,
            replacementIntervalDays: 90,
            part: {
              id: 'part-overdue',
              partCode: 'PRT-001',
              name: 'Vòng bi trục chính SKF',
              category: 'Bạc đạn',
              unit: 'Cái',
              unitPrice: 1200000,
              currentStock: 0,
              shelfLocation: 'Kệ A1',
            },
          },
          {
            // DUE_SOON: 2500 - 2050 = 450h, interval 500h -> remaining 50h (biên <= 50); LOW_STOCK (1 < 2)
            partId: 'part-due-soon',
            standardQuantity: 2,
            installationPosition: null,
            isCritical: false,
            replacementIntervalHours: 500,
            replacementIntervalDays: null,
            part: {
              id: 'part-due-soon',
              partCode: 'PRT-002',
              name: 'Lọc dầu thủy lực',
              category: 'Lọc',
              unit: 'Bộ',
              unitPrice: 450000,
              currentStock: 1,
              shelfLocation: null,
            },
          },
          {
            // GOOD + clamp âm về 0: lastReplacedOperatingHours = 2600 > 2500 -> hoursSince = 0, remaining = 1000; AVAILABLE (5 >= 1)
            partId: 'part-good',
            standardQuantity: 1,
            installationPosition: 'Bơm dầu',
            isCritical: false,
            replacementIntervalHours: 1000,
            replacementIntervalDays: 180,
            part: {
              id: 'part-good',
              partCode: 'PRT-003',
              name: 'Phớt chắn dầu Viton',
              category: 'Gioăng phớt',
              unit: 'Cái',
              unitPrice: 150000,
              currentStock: 5,
              shelfLocation: 'Kệ B2',
            },
          },
          {
            // NO_INTERVAL: replacementIntervalHours = null -> remaining = null; AVAILABLE
            partId: 'part-no-interval',
            standardQuantity: 0,
            installationPosition: 'Vỏ máy',
            isCritical: false,
            replacementIntervalHours: null,
            replacementIntervalDays: null,
            part: {
              id: 'part-no-interval',
              partCode: 'PRT-004',
              name: 'Bu lông nắp bảo vệ',
              category: 'Cơ khí',
              unit: 'Cái',
              unitPrice: 20000,
              currentStock: 10,
              shelfLocation: 'Kệ C3',
            },
          },
          {
            // BOM hỏng dữ liệu (part = null) phải bị lọc bỏ an toàn không gây 500
            partId: 'part-corrupt',
            standardQuantity: 1,
            part: null,
          },
        ],
      };

      const historyLogs = [
        {
          id: 'h-1',
          title: 'Thay lọc dầu và phớt',
          eventType: 'PREVENTIVE',
          isFailureCounted: false,
          actualRepairTimeHours: 0,
          operatingHoursAtFailure: 2050,
          repairEndTime: repairDate2,
          createdAt: repairDate2,
          partsReplaced: [null, { partCode: 'PRT-002' }],
        },
        {
          id: 'h-2',
          title: 'Hỏng trục chính',
          eventType: 'BREAKDOWN',
          isFailureCounted: true,
          actualRepairTimeHours: 4,
          operatingHoursAtFailure: 1900,
          repairEndTime: repairDate1,
          createdAt: repairDate1,
          partsReplaced: [{ partId: 'part-overdue' }],
        },
        {
          id: 'h-3',
          title: 'Kiểm tra đồng hồ bất thường',
          eventType: 'INSPECTION',
          isFailureCounted: false,
          actualRepairTimeHours: 0,
          operatingHoursAtFailure: 2600,
          repairEndTime: null,
          createdAt: repairDate1,
          partsReplaced: [{ partId: 'part-good' }],
        },
        {
          id: 'h-4',
          title: 'Sự cố cảm biến',
          eventType: 'BREAKDOWN',
          isFailureCounted: true,
          actualRepairTimeHours: 6,
          operatingHoursAtFailure: 1500,
          createdAt: repairDate1,
          partsReplaced: [],
        },
        { id: 'h-5', title: 'Bảo trì 5', isFailureCounted: false, createdAt: repairDate1 },
        { id: 'h-6', title: 'Bảo trì 6', isFailureCounted: false, createdAt: repairDate1 },
      ];

      assetRepo.findOne.mockResolvedValue(assetWithBom);
      historyRepo.find.mockResolvedValue(historyLogs);

      const result = await service.scanQrAndGetInspectionDetails('AST-001');

      expect(result.asset.location?.factoryArea).toBeNull();
      expect(result.periodicReplacementParts).toHaveLength(4);

      const overduePart = result.periodicReplacementParts[0];
      expect(overduePart).toEqual(
        expect.objectContaining({
          partId: 'part-overdue',
          lastReplacedOperatingHours: 1900,
          lastReplacedDate: repairDate1,
          hoursSinceLastReplacement: 600,
          remainingHoursUntilReplacement: -100,
          maintenanceStatus: 'OVERDUE',
          stockStatus: 'OUT_OF_STOCK',
        }),
      );

      const dueSoonPart = result.periodicReplacementParts[1];
      expect(dueSoonPart).toEqual(
        expect.objectContaining({
          partId: 'part-due-soon',
          installationPosition: 'Trục truyền động',
          shelfLocation: 'Chưa xếp kệ',
          lastReplacedOperatingHours: 2050,
          lastReplacedDate: repairDate2,
          hoursSinceLastReplacement: 450,
          remainingHoursUntilReplacement: 50,
          maintenanceStatus: 'DUE_SOON',
          stockStatus: 'LOW_STOCK',
        }),
      );

      const goodPart = result.periodicReplacementParts[2];
      expect(goodPart).toEqual(
        expect.objectContaining({
          partId: 'part-good',
          hoursSinceLastReplacement: 0,
          remainingHoursUntilReplacement: 1000,
          maintenanceStatus: 'GOOD',
          stockStatus: 'AVAILABLE',
        }),
      );

      const noIntervalPart = result.periodicReplacementParts[3];
      expect(noIntervalPart).toEqual(
        expect.objectContaining({
          partId: 'part-no-interval',
          standardQuantity: 1,
          remainingHoursUntilReplacement: null,
          maintenanceStatus: 'NO_INTERVAL',
          stockStatus: 'AVAILABLE',
        }),
      );

      // 2 sự cố: totalRepair = 10h -> MTTR = 5h, MTBF = 2500/2 = 1250h
      expect(result.maintenanceOverview).toEqual(
        expect.objectContaining({
          totalFailures: 2,
          mttrHours: 5,
          mtbfHours: 1250,
          quality: 'CALCULATED',
          overduePartsCount: 1,
          dueSoonPartsCount: 1,
          hasUrgentMaintenance: true,
        }),
      );
      expect(result.recentMaintenanceHistory).toHaveLength(5);
    });

    it('đặt hasUrgentMaintenance = true khi thiết bị đang DOWN dù không có phụ tùng quá hạn và trả NO_FAILURES khi chưa có sự cố', async () => {
      assetRepo.findOne.mockResolvedValue({
        ...mockAsset,
        status: AssetStatus.DOWN,
        location: null,
        specifications: null,
        bomParts: [],
      });
      historyRepo.find.mockResolvedValue([]);

      const result = await service.scanQrAndGetInspectionDetails('AST-001');

      expect(result.asset.location).toBeNull();
      expect(result.asset.specifications).toEqual({});
      expect(result.maintenanceOverview).toEqual(
        expect.objectContaining({
          totalFailures: 0,
          mttrHours: null,
          mtbfHours: null,
          availabilityPercentage: null,
          quality: 'NO_FAILURES',
          overduePartsCount: 0,
          dueSoonPartsCount: 0,
          hasUrgentMaintenance: true,
        }),
      );
      expect(result.recentMaintenanceHistory).toEqual([]);
    });
  });
});
