import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AssetsController } from './assets.controller';
import { AssetsService } from './assets.service';
import { AssetCriticality, AssetStatus } from './entities/asset.entity';

describe('AssetsController (HTTP Routes, Query & @Roles)', () => {
  let app: INestApplication;

  const service = {
    findAll: jest.fn(),
    getOverview: jest.fn(),
    findByCode: jest.fn(),
    getQrCodeData: jest.fn(),
    getQrBuffer: jest.fn(),
    scanQrAndGetInspectionDetails: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    getMaintenanceHistory: jest.fn(),
  };

  const assetId = 'a0000000-0000-4000-8000-000000000001';
  const seededLocationId = 'a0000000-0000-0000-0000-000000000002';
  const base = '/assets';
  const api = () => request(app.getHttpServer());

  const validCreateBody = {
    assetCode: '  AST-501  ',
    name: '  Máy Phay CNC 5 Trục  ',
    category: '  Gia công CNC  ',
    locationId: seededLocationId,
    criticality: AssetCriticality.HIGH,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AssetsController],
      providers: [{ provide: AssetsService, useValue: service }],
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
      await api().get(base).set('x-test-auth', 'none').expect(401);
      await api()
        .post(base)
        .set('x-test-auth', 'none')
        .send(validCreateBody)
        .expect(401);
      await api()
        .delete(`${base}/${assetId}`)
        .set('x-test-auth', 'none')
        .expect(401);

      expect(service.findAll).not.toHaveBeenCalled();
      expect(service.create).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });
  });

  describe('GET routes & Query Validation', () => {
    it('GET /assets chuẩn hóa phân trang, bộ lọc, sort và chấp nhận locationId seed Zentech', async () => {
      const payload = {
        success: true,
        data: [{ id: assetId, assetCode: 'AST-001' }],
        meta: { total: 1, page: 2, limit: 20, totalPages: 1 },
      };
      service.findAll.mockResolvedValue(payload);

      await api()
        .get(base)
        .query({
          page: '2',
          limit: '20',
          search: '  AST-001  ',
          status: 'ALL',
          criticality: 'high',
          category: 'all',
          locationId: seededLocationId,
          includeChildLocations: 'false',
          sortBy: 'operatingHours',
          sortOrder: 'desc',
        })
        .expect(200, payload);

      expect(service.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 2,
          limit: 20,
          search: 'AST-001',
          status: undefined,
          criticality: AssetCriticality.HIGH,
          category: undefined,
          locationId: seededLocationId,
          includeChildLocations: false,
          sortBy: 'operatingHours',
          sortOrder: 'DESC',
        }),
      );
    });

    it('GET /assets trả về 400 khi limit=0, limit>500, sai locationId hoặc query lạ', async () => {
      await api().get(base).query({ limit: '0' }).expect(400);
      await api().get(base).query({ limit: '501' }).expect(400);
      await api().get(base).query({ locationId: 'not-a-uuid' }).expect(400);
      await api().get(base).query({ unknownParam: '1' }).expect(400);

      expect(service.findAll).not.toHaveBeenCalled();
    });

    it('GET /assets/overview định tuyến đúng mà không bị nhầm vào :id', async () => {
      const overview = { totalAssets: 300 };
      service.getOverview.mockResolvedValue(overview);

      await api().get(`${base}/overview`).expect(200, overview);

      expect(service.getOverview).toHaveBeenCalledTimes(1);
      expect(service.findOne).not.toHaveBeenCalled();
    });

    it('GET /assets/code/:code và /assets/code/:code/qr-code gọi đúng service', async () => {
      service.findByCode.mockResolvedValue({ assetCode: 'AST-001' });
      service.getQrCodeData.mockResolvedValue({ qrDataUrl: 'data:image/png;base64,...' });

      await api().get(`${base}/code/AST-001`).expect(200, { assetCode: 'AST-001' });
      await api()
        .get(`${base}/code/AST-001/qr-code`)
        .expect(200, { qrDataUrl: 'data:image/png;base64,...' });

      expect(service.findByCode).toHaveBeenCalledWith('AST-001');
      expect(service.getQrCodeData).toHaveBeenCalledWith('AST-001');
    });

    it('GET /assets/code/:code/qr-image và /assets/:id/qr-image trả về binary image/png kèm header', async () => {
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
      service.getQrBuffer.mockResolvedValue({
        buffer: pngBytes,
        assetCode: 'AST-001',
      });

      const resByCode = await api()
        .get(`${base}/code/AST-001/qr-image`)
        .expect(200)
        .expect('Content-Type', /image\/png/)
        .expect('Content-Disposition', 'inline; filename="QR-AST-001.png"');
      expect(Buffer.from(resByCode.body)).toEqual(pngBytes);

      const resById = await api()
        .get(`${base}/${assetId}/qr-image`)
        .expect(200)
        .expect('Content-Type', /image\/png/)
        .expect('Content-Disposition', 'inline; filename="QR-AST-001.png"');
      expect(Buffer.from(resById.body)).toEqual(pngBytes);

      expect(service.getQrBuffer).toHaveBeenNthCalledWith(1, 'AST-001');
      expect(service.getQrBuffer).toHaveBeenNthCalledWith(2, assetId);
    });

    it('GET /assets/scan-qr và /assets/inspect/:identifier gọi đúng scanQrAndGetInspectionDetails', async () => {
      const inspection = { asset: { assetCode: 'AST-001' }, bomSummary: [] };
      service.scanQrAndGetInspectionDetails.mockResolvedValue(inspection);

      await api()
        .get(`${base}/scan-qr`)
        .query({ code: 'AST-001' })
        .expect(200, inspection);
      await api().get(`${base}/inspect/AST-001`).expect(200, inspection);

      expect(service.scanQrAndGetInspectionDetails).toHaveBeenNthCalledWith(1, 'AST-001');
      expect(service.scanQrAndGetInspectionDetails).toHaveBeenNthCalledWith(2, 'AST-001');
      expect(service.findOne).not.toHaveBeenCalled();
    });

    it('GET /assets/:id, /:id/qr-code và /:id/history kiểm tra ParseUUIDPipe và gọi đúng service', async () => {
      service.findOne.mockResolvedValue({ id: assetId });
      service.getQrCodeData.mockResolvedValue({ assetId });
      service.getMaintenanceHistory.mockResolvedValue({ assetId, totalEvents: 2 });

      await api().get(`${base}/invalid-uuid`).expect(400);
      await api().get(`${base}/invalid-uuid/qr-code`).expect(400);
      await api().get(`${base}/invalid-uuid/history`).expect(400);

      await api().get(`${base}/${assetId}`).expect(200, { id: assetId });
      await api().get(`${base}/${assetId}/qr-code`).expect(200, { assetId });
      await api()
        .get(`${base}/${assetId}/history`)
        .expect(200, { assetId, totalEvents: 2 });

      expect(service.findOne).toHaveBeenCalledWith(assetId);
      expect(service.getQrCodeData).toHaveBeenCalledWith(assetId);
      expect(service.getMaintenanceHistory).toHaveBeenCalledWith(assetId);
    });
  });

  describe('Mutation Routes & @Roles RBAC', () => {
    it.each(['ADMIN', 'MAINTENANCE_MANAGER'])(
      'cho phép %s thực hiện POST, PATCH, PATCH /status và DELETE thiết bị',
      async (role) => {
        service.create.mockResolvedValue({ id: assetId, assetCode: 'AST-501' });
        service.update.mockResolvedValue({ id: assetId, name: 'Máy CNC Updated' });
        service.updateStatus.mockResolvedValue({
          id: assetId,
          status: AssetStatus.MAINTENANCE,
        });
        service.remove.mockResolvedValue({ success: true });

        await api()
          .post(base)
          .set('x-test-role', role)
          .send(validCreateBody)
          .expect(201, { id: assetId, assetCode: 'AST-501' });

        await api()
          .patch(`${base}/${assetId}`)
          .set('x-test-role', role)
          .send({ name: '  Máy CNC Updated  ' })
          .expect(200, { id: assetId, name: 'Máy CNC Updated' });

        await api()
          .patch(`${base}/${assetId}/status`)
          .set('x-test-role', role)
          .send({ status: AssetStatus.MAINTENANCE, reason: 'Bảo trì định kỳ' })
          .expect(200, { id: assetId, status: AssetStatus.MAINTENANCE });

        await api()
          .delete(`${base}/${assetId}`)
          .set('x-test-role', role)
          .expect(200, { success: true });

        expect(service.create).toHaveBeenCalledWith(
          expect.objectContaining({
            assetCode: 'AST-501',
            name: 'Máy Phay CNC 5 Trục',
            category: 'Gia công CNC',
            locationId: seededLocationId,
          }),
        );
        expect(service.update).toHaveBeenCalledWith(
          assetId,
          expect.objectContaining({ name: 'Máy CNC Updated' }),
        );
        expect(service.updateStatus).toHaveBeenCalledWith(assetId, {
          status: AssetStatus.MAINTENANCE,
          reason: 'Bảo trì định kỳ',
        });
        expect(service.remove).toHaveBeenCalledWith(assetId);
      },
    );

    it('TECHNICIAN được đọc và PATCH /:id/status nhưng bị 403 ở POST, PATCH /:id, DELETE /:id', async () => {
      service.findAll.mockResolvedValue({ success: true, data: [], meta: { total: 0 } });
      service.updateStatus.mockResolvedValue({ id: assetId, status: AssetStatus.DOWN });

      await api().get(base).set('x-test-role', 'TECHNICIAN').expect(200);
      await api()
        .patch(`${base}/${assetId}/status`)
        .set('x-test-role', 'TECHNICIAN')
        .send({ status: AssetStatus.DOWN })
        .expect(200, { id: assetId, status: AssetStatus.DOWN });

      await api()
        .post(base)
        .set('x-test-role', 'TECHNICIAN')
        .send(validCreateBody)
        .expect(403);
      await api()
        .patch(`${base}/${assetId}`)
        .set('x-test-role', 'TECHNICIAN')
        .send({ name: 'Sửa trái phép' })
        .expect(403);
      await api()
        .delete(`${base}/${assetId}`)
        .set('x-test-role', 'TECHNICIAN')
        .expect(403);

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('WAREHOUSE_KEEPER được xem danh sách nhưng bị 403 ở tất cả thao tác ghi/đổi trạng thái/xóa', async () => {
      service.findAll.mockResolvedValue({ success: true, data: [], meta: { total: 0 } });

      await api().get(base).set('x-test-role', 'WAREHOUSE_KEEPER').expect(200);
      await api()
        .post(base)
        .set('x-test-role', 'WAREHOUSE_KEEPER')
        .send(validCreateBody)
        .expect(403);
      await api()
        .patch(`${base}/${assetId}/status`)
        .set('x-test-role', 'WAREHOUSE_KEEPER')
        .send({ status: AssetStatus.DOWN })
        .expect(403);
      await api()
        .patch(`${base}/${assetId}`)
        .set('x-test-role', 'WAREHOUSE_KEEPER')
        .send({ name: 'Sửa' })
        .expect(403);
      await api()
        .delete(`${base}/${assetId}`)
        .set('x-test-role', 'WAREHOUSE_KEEPER')
        .expect(403);

      expect(service.create).not.toHaveBeenCalled();
      expect(service.updateStatus).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('chặn payload sai DTO hoặc field không hợp lệ (400) trước khi gọi service', async () => {
      await api()
        .post(base)
        .send({ assetCode: '   ', name: 'Thiếu mã', category: 'CNC' })
        .expect(400);
      await api()
        .post(base)
        .send({ ...validCreateBody, injectedField: 'hack' })
        .expect(400);
      await api()
        .patch(`${base}/${assetId}/status`)
        .send({ status: 'BROKEN' })
        .expect(400);

      expect(service.create).not.toHaveBeenCalled();
      expect(service.updateStatus).not.toHaveBeenCalled();
    });
  });
});
