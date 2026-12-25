import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

describe('LocationsController (HTTP Routes, Query & @Roles)', () => {
  let app: INestApplication;

  const service = {
    getTree: jest.fn(),
    findAll: jest.fn(),
    getAssetsByLocation: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const locationId = 'a0000000-0000-4000-8000-000000000001';
  const seededParentId = 'a0000000-0000-0000-0000-000000000001';
  const base = '/locations';
  const api = () => request(app.getHttpServer());

  const validCreateBody = {
    code: 'LOC-WS-NEW',
    name: 'Phân xưởng CNC Mới',
    parentId: seededParentId,
    description: 'Khu gia công tự động',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [LocationsController],
      providers: [{ provide: LocationsService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          if (req.headers['x-test-auth'] === 'none') {
            throw new UnauthorizedException('Unauthorized');
          }
          const roleName = (req.headers['x-test-role'] as string) || 'ADMIN';
          req.user = { id: 'test-user', role: { name: roleName } };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('Authentication (JwtAuthGuard)', () => {
    it('trả về 401 khi gọi GET/POST/DELETE không có token xác thực', async () => {
      await api().get(`${base}/tree`).set('x-test-auth', 'none').expect(401);
      await api()
        .post(base)
        .set('x-test-auth', 'none')
        .send(validCreateBody)
        .expect(401);
      await api()
        .delete(`${base}/${locationId}`)
        .set('x-test-auth', 'none')
        .expect(401);

      expect(service.getTree).not.toHaveBeenCalled();
      expect(service.create).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });
  });

  describe('GET routes & Query Validation', () => {
    it('GET /locations/tree định tuyến đúng và truyền search đã trim vào getTree', async () => {
      const tree = [
        { id: seededParentId, code: 'LOC-FAC-01', assetCount: 1, totalAssetCount: 3, children: [] },
      ];
      service.getTree.mockResolvedValue(tree);

      await api().get(`${base}/tree`).expect(200, tree);
      await api().get(`${base}/tree`).query({ search: '  CNC  ' }).expect(200, tree);
      await api().get(`${base}/tree`).query({ search: '   ' }).expect(200, tree);

      expect(service.getTree).toHaveBeenNthCalledWith(1, undefined);
      expect(service.getTree).toHaveBeenNthCalledWith(2, 'CNC');
      expect(service.getTree).toHaveBeenNthCalledWith(3, undefined);
      expect(service.findOne).not.toHaveBeenCalled();
    });

    it('GET /locations/tree từ chối query parameter không hợp lệ (400)', async () => {
      await api().get(`${base}/tree`).query({ unknown: '1' }).expect(400);
      expect(service.getTree).not.toHaveBeenCalled();
    });

    it('GET /locations phân biệt asTree=true và danh sách phẳng mặc định', async () => {
      service.findAll.mockResolvedValue([{ id: locationId }]);

      await api().get(base).expect(200, [{ id: locationId }]);
      await api().get(base).query({ asTree: 'false' }).expect(200, [{ id: locationId }]);
      await api().get(base).query({ asTree: 'true' }).expect(200, [{ id: locationId }]);

      expect(service.findAll).toHaveBeenNthCalledWith(1, false);
      expect(service.findAll).toHaveBeenNthCalledWith(2, false);
      expect(service.findAll).toHaveBeenNthCalledWith(3, true);
    });

    it('GET /locations/:id và /locations/:id/assets kiểm tra ParseUUIDPipe và gọi đúng service', async () => {
      service.findOne.mockResolvedValue({ id: locationId, code: 'LOC-WS-A' });
      service.getAssetsByLocation.mockResolvedValue([{ id: 'ast-1' }]);

      await api().get(`${base}/not-a-uuid`).expect(400);
      await api().get(`${base}/not-a-uuid/assets`).expect(400);

      await api().get(`${base}/${locationId}`).expect(200, { id: locationId, code: 'LOC-WS-A' });
      await api().get(`${base}/${locationId}/assets`).expect(200, [{ id: 'ast-1' }]);

      expect(service.findOne).toHaveBeenCalledWith(locationId);
      expect(service.getAssetsByLocation).toHaveBeenCalledWith(locationId);
    });
  });

  describe('Mutation Routes & @Roles RBAC', () => {
    it.each(['ADMIN', 'MAINTENANCE_MANAGER'])(
      'cho phép %s thực hiện POST, PATCH và DELETE vị trí',
      async (role) => {
        service.create.mockResolvedValue({ id: locationId, ...validCreateBody });
        service.update.mockResolvedValue({ id: locationId, name: 'Xưởng Đã Cập Nhật' });
        service.remove.mockResolvedValue({ success: true, message: 'OK' });

        await api()
          .post(base)
          .set('x-test-role', role)
          .send(validCreateBody)
          .expect(201, { id: locationId, ...validCreateBody });

        await api()
          .patch(`${base}/${locationId}`)
          .set('x-test-role', role)
          .send({ name: 'Xưởng Đã Cập Nhật', parentId: seededParentId })
          .expect(200, { id: locationId, name: 'Xưởng Đã Cập Nhật' });

        await api()
          .delete(`${base}/${locationId}`)
          .set('x-test-role', role)
          .expect(200, { success: true, message: 'OK' });

        expect(service.create).toHaveBeenCalledWith(validCreateBody);
        expect(service.update).toHaveBeenCalledWith(locationId, {
          name: 'Xưởng Đã Cập Nhật',
          parentId: seededParentId,
        });
        expect(service.remove).toHaveBeenCalledWith(locationId);
      },
    );

    it.each(['TECHNICIAN', 'WAREHOUSE_KEEPER'])(
      'cho phép %s đọc cây/danh sách nhưng chặn 403 ở POST, PATCH, DELETE',
      async (role) => {
        service.getTree.mockResolvedValue([]);
        service.findAll.mockResolvedValue([]);
        service.findOne.mockResolvedValue({ id: locationId });
        service.getAssetsByLocation.mockResolvedValue([]);

        await api().get(`${base}/tree`).set('x-test-role', role).expect(200);
        await api().get(base).set('x-test-role', role).expect(200);
        await api().get(`${base}/${locationId}`).set('x-test-role', role).expect(200);
        await api().get(`${base}/${locationId}/assets`).set('x-test-role', role).expect(200);

        await api()
          .post(base)
          .set('x-test-role', role)
          .send(validCreateBody)
          .expect(403);
        await api()
          .patch(`${base}/${locationId}`)
          .set('x-test-role', role)
          .send({ name: 'Sửa trái phép' })
          .expect(403);
        await api()
          .delete(`${base}/${locationId}`)
          .set('x-test-role', role)
          .expect(403);

        expect(service.create).not.toHaveBeenCalled();
        expect(service.update).not.toHaveBeenCalled();
        expect(service.remove).not.toHaveBeenCalled();
      },
    );

    it('chặn payload sai DTO (thiếu code/name, parentId không hợp lệ, field thừa) với 400', async () => {
      await api().post(base).send({ code: 'LOC-01' }).expect(400);
      await api()
        .post(base)
        .send({ code: 'LOC-01', name: 'Xưởng', parentId: 'khong-phai-uuid' })
        .expect(400);
      await api()
        .post(base)
        .send({ ...validCreateBody, extraField: true })
        .expect(400);
      await api().patch(`${base}/bad-uuid`).send({ name: 'Test' }).expect(400);
      await api().delete(`${base}/bad-uuid`).expect(400);

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });
  });
});
