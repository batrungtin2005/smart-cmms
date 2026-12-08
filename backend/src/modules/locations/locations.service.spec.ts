import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { LocationsService } from './locations.service';
import { Location } from './entities/location.entity';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';

describe('LocationsService (Unit Tests)', () => {
  let service: LocationsService;
  let locationRepo: any;

  const now = new Date('2026-12-07T08:00:00.000Z');
  const rootId = 'a0000000-0000-4000-8000-000000000001';
  const workshopId = 'a0000000-0000-4000-8000-000000000002';
  const lineId = 'a0000000-0000-4000-8000-000000000003';
  const otherId = 'a0000000-0000-4000-8000-000000000004';

  const makeLocation = (overrides: Partial<Location> = {}): Location =>
    ({
      id: rootId,
      code: 'LOC-FAC-01',
      name: 'Nhà máy Zentech',
      description: 'Khu liên hợp sản xuất',
      parentId: null,
      parent: null,
      children: [],
      assets: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    }) as Location;

  const validationPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  beforeEach(() => {
    locationRepo = {
      findOne: jest.fn(),
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn((entity: any) => Promise.resolve(entity)),
      createQueryBuilder: jest.fn(),
    };

    service = new LocationsService(locationRepo);
  });

  describe('DTO Validation Rules', () => {
    it('chấp nhận CreateLocationDto hợp lệ', async () => {
      const dto = {
        code: 'LOC-WS-A',
        name: 'Phân xưởng CNC',
        parentId: rootId,
        description: 'Khu gia công chính xác',
      };

      const result = await validationPipe.transform(dto, {
        type: 'body',
        metatype: CreateLocationDto,
      });

      expect(result.code).toBe('LOC-WS-A');
      expect(result.name).toBe('Phân xưởng CNC');
      expect(result.parentId).toBe(rootId);
    });

    it('từ chối CreateLocationDto khi thiếu code hoặc name', async () => {
      await expect(
        validationPipe.transform(
          { code: 'LOC-WS-A' },
          { type: 'body', metatype: CreateLocationDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        validationPipe.transform(
          { name: 'Phân xưởng thiếu mã' },
          { type: 'body', metatype: CreateLocationDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('từ chối parentId không phải UUID v4 hợp lệ', async () => {
      await expect(
        validationPipe.transform(
          { code: 'LOC-WS-A', name: 'Xưởng A', parentId: 'not-a-uuid' },
          { type: 'body', metatype: CreateLocationDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        validationPipe.transform(
          { parentId: 'invalid-uuid' },
          { type: 'body', metatype: UpdateLocationDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getTree', () => {
    it('dựng đúng cây thư mục 3 cấp (Nhà máy -> Phân xưởng -> Dây chuyền) kèm assetCount', async () => {
      const factory = makeLocation({
        id: rootId,
        code: 'LOC-FAC-01',
        name: 'Nhà máy Zentech',
        parentId: null,
        assets: [{ id: 'ast-1', isActive: true } as any],
      });
      const workshop = makeLocation({
        id: workshopId,
        code: 'LOC-WS-A',
        name: 'Phân xưởng CNC',
        parentId: rootId,
        assets: [
          { id: 'ast-2', isActive: true } as any,
          { id: 'ast-3', isActive: true } as any,
        ],
      });
      const line = makeLocation({
        id: lineId,
        code: 'LOC-LINE-01',
        name: 'Dây chuyền 01',
        parentId: workshopId,
        assets: [],
      });

      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([factory, workshop, line]),
      };
      locationRepo.createQueryBuilder.mockReturnValue(qb);

      const tree = await service.getTree();

      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith(
        'location.assets',
        'asset',
        'asset.isActive = :active',
        { active: true },
      );
      expect(qb.where).toHaveBeenCalledWith('location.isActive = :isActive', {
        isActive: true,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('location.code', 'ASC');

      expect(tree).toHaveLength(1);
      expect(tree[0].id).toBe(rootId);
      expect(tree[0].assetCount).toBe(1);
      expect(tree[0].totalAssetCount).toBe(3);
      expect(tree[0].children).toHaveLength(1);

      const workshopNode = tree[0].children[0];
      expect(workshopNode.id).toBe(workshopId);
      expect(workshopNode.assetCount).toBe(2);
      expect(workshopNode.totalAssetCount).toBe(2);
      expect(workshopNode.children).toHaveLength(1);

      const lineNode = workshopNode.children[0];
      expect(lineNode.id).toBe(lineId);
      expect(lineNode.assetCount).toBe(0);
      expect(lineNode.totalAssetCount).toBe(0);
      expect(lineNode.children).toEqual([]);
    });

    it('lọc cây vị trí theo từ khóa search mà vẫn giữ nguyên đường dẫn cha -> con', async () => {
      const factory = makeLocation({
        id: rootId,
        code: 'LOC-FAC-01',
        name: 'Nhà máy Zentech',
        parentId: null,
        assets: [],
      });
      const workshopA = makeLocation({
        id: workshopId,
        code: 'LOC-WS-A',
        name: 'Phân xưởng CNC',
        parentId: rootId,
        assets: [{ id: 'ast-1', isActive: true } as any],
      });
      const workshopB = makeLocation({
        id: otherId,
        code: 'LOC-WS-B',
        name: 'Phân xưởng Đúc',
        parentId: rootId,
        assets: [],
      });

      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([factory, workshopA, workshopB]),
      };
      locationRepo.createQueryBuilder.mockReturnValue(qb);

      const filtered = await service.getTree('cnc');

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe(rootId);
      expect(filtered[0].children).toHaveLength(1);
      expect(filtered[0].children[0].id).toBe(workshopId);
    });

    it('đưa node có parentId không tồn tại trong danh sách active lên cấp gốc', async () => {
      const orphan = makeLocation({
        id: lineId,
        code: 'LOC-ORPHAN',
        name: 'Khu vực mất cha',
        parentId: 'a0000000-0000-4000-8000-999999999999',
        assets: undefined as any,
      });

      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([orphan]),
      };
      locationRepo.createQueryBuilder.mockReturnValue(qb);

      const tree = await service.getTree();

      expect(tree).toHaveLength(1);
      expect(tree[0].id).toBe(lineId);
      expect(tree[0].assetCount).toBe(0);
    });

    it('trả về mảng rỗng khi không có vị trí nào hoạt động', async () => {
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      };
      locationRepo.createQueryBuilder.mockReturnValue(qb);

      const tree = await service.getTree();
      expect(tree).toEqual([]);
    });
  });

  describe('findAll', () => {
    it('gọi getTree khi asTree = true', async () => {
      const treeSpy = jest.spyOn(service, 'getTree').mockResolvedValue([]);

      const result = await service.findAll(true);

      expect(treeSpy).toHaveBeenCalledTimes(1);
      expect(result).toEqual([]);
    });

    it('trả về danh sách phẳng kèm parent và assetCount khi asTree = false', async () => {
      const flatList = [makeLocation({ id: rootId }), makeLocation({ id: workshopId, parentId: rootId })];
      const subQb = { where: jest.fn().mockReturnThis() };
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        loadRelationCountAndMap: jest.fn().mockImplementation((_map, _rel, _alias, cb) => {
          cb(subQb);
          return qb;
        }),
        where: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(flatList),
      };
      locationRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findAll(false);

      expect(result).toHaveLength(2);
      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('location.parent', 'parent');
      expect(subQb.where).toHaveBeenCalledWith('asset.isActive = :active', { active: true });
      expect(qb.where).toHaveBeenCalledWith('location.isActive = :isActive', { isActive: true });
      expect(qb.orderBy).toHaveBeenCalledWith('location.code', 'ASC');
    });
  });

  describe('findOne', () => {
    it('trả về chi tiết vị trí khi tồn tại và đang active', async () => {
      const loc = makeLocation();
      locationRepo.findOne.mockResolvedValue(loc);

      const result = await service.findOne(rootId);

      expect(result).toEqual(loc);
      expect(locationRepo.findOne).toHaveBeenCalledWith({
        where: { id: rootId, isActive: true },
        relations: ['parent', 'children', 'assets'],
      });
    });

    it('ném NotFoundException khi vị trí không tồn tại hoặc đã bị vô hiệu hóa', async () => {
      locationRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne(rootId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('tạo vị trí cấp gốc thành công, chuẩn hóa code in hoa và trim name', async () => {
      locationRepo.findOne.mockResolvedValue(null);
      const saved = makeLocation({
        code: 'LOC-WS-NEW',
        name: 'Phân xưởng Mới',
        description: 'Mô tả',
      });
      locationRepo.save.mockResolvedValue(saved);

      const result = await service.create({
        code: '  loc-ws-new  ',
        name: '  Phân xưởng Mới  ',
        description: 'Mô tả',
      });

      expect(locationRepo.findOne).toHaveBeenCalledWith({
        where: { code: 'LOC-WS-NEW' },
      });
      expect(locationRepo.create).toHaveBeenCalledWith({
        code: 'LOC-WS-NEW',
        name: 'Phân xưởng Mới',
        description: 'Mô tả',
      });
      expect(locationRepo.save).toHaveBeenCalled();
      expect(result.code).toBe('LOC-WS-NEW');
    });

    it('tạo vị trí cấp con thành công khi parentId tồn tại và đang active', async () => {
      const parent = makeLocation({ id: rootId, isActive: true });
      locationRepo.findOne
        .mockResolvedValueOnce(null) // kiểm tra trùng code
        .mockResolvedValueOnce(parent); // kiểm tra parent tồn tại

      const created = makeLocation({
        id: workshopId,
        code: 'LOC-WS-A',
        name: 'Xưởng A',
        parentId: rootId,
      });
      locationRepo.save.mockResolvedValue(created);

      const result = await service.create({
        code: 'loc-ws-a',
        name: 'Xưởng A',
        parentId: rootId,
      });

      expect(locationRepo.findOne).toHaveBeenNthCalledWith(2, {
        where: { id: rootId, isActive: true },
      });
      expect(result.parentId).toBe(rootId);
    });

    it('ném ConflictException khi mã vị trí đã tồn tại', async () => {
      locationRepo.findOne.mockResolvedValue(makeLocation({ code: 'LOC-FAC-01' }));

      await expect(
        service.create({
          code: ' loc-fac-01 ',
          name: 'Trùng mã',
        }),
      ).rejects.toThrow(ConflictException);

      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('ném NotFoundException khi parentId không tồn tại hoặc đã bị vô hiệu hóa', async () => {
      locationRepo.findOne
        .mockResolvedValueOnce(null) // code chưa tồn tại
        .mockResolvedValueOnce(null); // parent không tồn tại

      await expect(
        service.create({
          code: 'LOC-WS-B',
          name: 'Xưởng B',
          parentId: rootId,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(locationRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('cập nhật code, name, description và parentId thành công', async () => {
      const existing = makeLocation({ id: workshopId, code: 'LOC-WS-A', name: 'Xưởng cũ' });
      const newParent = makeLocation({ id: rootId, isActive: true });

      locationRepo.findOne
        .mockResolvedValueOnce(existing) // findOne(id)
        .mockResolvedValueOnce(null) // kiểm tra trùng code mới
        .mockResolvedValueOnce(newParent); // kiểm tra parent mới

      const result = await service.update(workshopId, {
        code: ' loc-ws-a2 ',
        name: '  Xưởng CNC Mới  ',
        description: 'Đã cập nhật',
        parentId: rootId,
      });

      expect(result.code).toBe('LOC-WS-A2');
      expect(result.name).toBe('Xưởng CNC Mới');
      expect(result.description).toBe('Đã cập nhật');
      expect(result.parentId).toBe(rootId);
      expect(locationRepo.save).toHaveBeenCalledWith(existing);
    });

    it('ném ConflictException khi đổi sang mã code đã thuộc vị trí khác', async () => {
      const existing = makeLocation({ id: workshopId, code: 'LOC-WS-A' });
      const duplicate = makeLocation({ id: otherId, code: 'LOC-WS-B' });

      locationRepo.findOne
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(duplicate);

      await expect(
        service.update(workshopId, { code: 'loc-ws-b' }),
      ).rejects.toThrow(ConflictException);

      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('ném BadRequestException khi đặt chính nó làm vị trí cha (chống vòng lặp cây)', async () => {
      const existing = makeLocation({ id: workshopId });
      locationRepo.findOne.mockResolvedValueOnce(existing);

      await expect(
        service.update(workshopId, { parentId: workshopId }),
      ).rejects.toThrow(BadRequestException);

      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('ném NotFoundException khi parentId mới không tồn tại', async () => {
      const existing = makeLocation({ id: workshopId });
      locationRepo.findOne
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(null);

      await expect(
        service.update(workshopId, { parentId: otherId }),
      ).rejects.toThrow(NotFoundException);

      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('cho phép gỡ parentId về null để chuyển thành node gốc', async () => {
      const existing = makeLocation({ id: workshopId, parentId: rootId });
      locationRepo.findOne.mockResolvedValueOnce(existing);

      const result = await service.update(workshopId, {
        parentId: null as any,
      });

      expect(result.parentId).toBeNull();
      expect(locationRepo.save).toHaveBeenCalledWith(existing);
    });

    it('ném NotFoundException khi vị trí cần sửa không tồn tại', async () => {
      locationRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(workshopId, { name: 'Không tồn tại' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove (Soft Delete & Ràng buộc bảo vệ dữ liệu)', () => {
    it('ném NotFoundException khi không tìm thấy vị trí cần xóa', async () => {
      locationRepo.findOne.mockResolvedValue(null);

      await expect(service.remove(workshopId)).rejects.toThrow(NotFoundException);
      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('chặn xóa (ConflictException) khi vị trí đang có thiết bị hoạt động trực thuộc', async () => {
      const locWithActiveAssets = makeLocation({
        id: workshopId,
        code: 'LOC-WS-A',
        children: [],
        assets: [
          { id: 'ast-1', isActive: true } as any,
          { id: 'ast-2', isActive: true } as any,
          { id: 'ast-3', isActive: false } as any,
        ],
      });
      locationRepo.findOne.mockResolvedValue(locWithActiveAssets);

      await expect(service.remove(workshopId)).rejects.toThrow(ConflictException);
      await expect(service.remove(workshopId)).rejects.toThrow(
        'đang có 2 thiết bị trực thuộc',
      );
      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('chặn xóa (ConflictException) khi vị trí đang có vị trí con hoạt động trực thuộc', async () => {
      const locWithActiveChildren = makeLocation({
        id: rootId,
        code: 'LOC-FAC-01',
        children: [
          makeLocation({ id: workshopId, isActive: true }),
          makeLocation({ id: otherId, isActive: false }),
        ],
        assets: [],
      });
      locationRepo.findOne.mockResolvedValue(locWithActiveChildren);

      await expect(service.remove(rootId)).rejects.toThrow(ConflictException);
      await expect(service.remove(rootId)).rejects.toThrow(
        'đang có 1 vị trí cấp con trực thuộc',
      );
      expect(locationRepo.save).not.toHaveBeenCalled();
    });

    it('xóa mềm thành công (isActive = false) khi không còn vị trí con và thiết bị đang hoạt động', async () => {
      const deletableLoc = makeLocation({
        id: lineId,
        code: 'LOC-LINE-01',
        name: 'Dây chuyền 01',
        children: [makeLocation({ id: otherId, isActive: false })],
        assets: [{ id: 'ast-inactive', isActive: false } as any],
        isActive: true,
      });
      locationRepo.findOne.mockResolvedValue(deletableLoc);

      const result = await service.remove(lineId);

      expect(deletableLoc.isActive).toBe(false);
      expect(locationRepo.save).toHaveBeenCalledWith(deletableLoc);
      expect(result).toEqual({
        success: true,
        message: 'Đã vô hiệu hóa thành công vị trí: Dây chuyền 01 (LOC-LINE-01)',
      });
    });
  });

  describe('getAssetsByLocation', () => {
    it('trả về danh sách thiết bị thuộc vị trí', async () => {
      const assets = [{ id: 'ast-1' }, { id: 'ast-2' }] as any[];
      locationRepo.findOne.mockResolvedValue(makeLocation({ assets }));

      const result = await service.getAssetsByLocation(rootId);

      expect(result).toEqual(assets);
    });

    it('trả về mảng rỗng khi vị trí chưa có thiết bị', async () => {
      locationRepo.findOne.mockResolvedValue(makeLocation({ assets: undefined as any }));

      const result = await service.getAssetsByLocation(rootId);

      expect(result).toEqual([]);
    });

    it('ném NotFoundException nếu vị trí không tồn tại', async () => {
      locationRepo.findOne.mockResolvedValue(null);

      await expect(service.getAssetsByLocation(rootId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
