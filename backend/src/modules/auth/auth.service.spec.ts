import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  genSalt: jest.fn(),
  hash: jest.fn(),
  compare: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;
  let userRepo: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let roleRepo: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let jwtService: { sign: jest.Mock };
  let configService: { get: jest.Mock };

  const adminRole = { id: 1, name: 'ADMIN', description: 'Quản trị hệ thống' };
  const techRole = {
    id: 3,
    name: 'TECHNICIAN',
    description: 'Kỹ thuật viên hiện trường',
  };

  const baseUser = {
    id: '00000000-0000-4000-8000-000000000001',
    username: 'ktv01',
    email: 'ktv01@zentech.vn',
    passwordHash: 'hashed-password',
    fullName: 'Kỹ thuật viên 01',
    phoneNumber: '0909000001',
    role: techRole,
    isActive: true,
  };

  beforeEach(() => {
    userRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn((data) => Promise.resolve({ id: baseUser.id, ...data })),
    };
    roleRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn((data) => Promise.resolve(data)),
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('signed-jwt-token'),
    };
    configService = {
      get: jest.fn((_key: string, defaultVal: string) => defaultVal),
    };

    service = new AuthService(
      userRepo as any,
      roleRepo as any,
      jwtService as any,
      configService as any,
    );

    jest.clearAllMocks();
  });

  describe('seedDefaultRolesAndAdmin', () => {
    it('creates missing default roles and initial admin account', async () => {
      roleRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(adminRole);
      userRepo.findOne.mockResolvedValueOnce(null);
      (bcrypt.genSalt as jest.Mock).mockResolvedValueOnce('salt');
      (bcrypt.hash as jest.Mock).mockResolvedValueOnce('hashed-admin');

      await service.seedDefaultRolesAndAdmin();

      expect(roleRepo.save).toHaveBeenCalledTimes(4);
      expect(bcrypt.hash).toHaveBeenCalledWith('Admin@123456', 'salt');
      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'admin',
          email: 'admin@smartcmms.com',
          passwordHash: 'hashed-admin',
          role: adminRole,
          isActive: true,
        }),
      );
    });

    it('skips creating roles and admin when they already exist', async () => {
      roleRepo.findOne.mockResolvedValue(adminRole);
      userRepo.findOne.mockResolvedValue({ id: 'admin-id', username: 'admin' });

      await service.seedDefaultRolesAndAdmin();

      expect(roleRepo.save).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('logs warning without throwing when database is unavailable during bootstrap', async () => {
      roleRepo.findOne.mockRejectedValueOnce(new Error('relation roles missing'));

      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    });
  });

  describe('login', () => {
    it('returns accessToken and user without passwordHash on valid credentials', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });
      (bcrypt.compare as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.login({
        username: 'ktv01',
        password: 'Password123',
      });

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: [{ username: 'ktv01' }, { email: 'ktv01' }],
        relations: ['role'],
      });
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: baseUser.id,
        username: 'ktv01',
        role: 'TECHNICIAN',
      });
      expect(result.accessToken).toBe('signed-jwt-token');
      expect(result.tokenType).toBe('Bearer');
      expect((result.user as any).passwordHash).toBeUndefined();
    });

    it('throws UnauthorizedException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.login({ username: 'unknown', password: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when user account is inactive', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser, isActive: false });

      await expect(
        service.login({ username: 'ktv01', password: 'Password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when password does not match', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });
      (bcrypt.compare as jest.Mock).mockResolvedValueOnce(false);

      await expect(
        service.login({ username: 'ktv01', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getProfile', () => {
    it('returns user profile omitting passwordHash', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });

      const profile = await service.getProfile(baseUser.id);

      expect(profile.username).toBe('ktv01');
      expect((profile as any).passwordHash).toBeUndefined();
    });

    it('throws NotFoundException when user does not exist', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.getProfile('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('createUser', () => {
    const createDto = {
      username: 'newtech',
      email: 'newtech@zentech.vn',
      password: 'Secret@123',
      fullName: 'New Technician',
      phoneNumber: '0909111222',
      roleId: 3,
    };

    it('hashes password, assigns role, and returns user without passwordHash', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);
      roleRepo.findOne.mockResolvedValueOnce(techRole);
      (bcrypt.genSalt as jest.Mock).mockResolvedValueOnce('salt');
      (bcrypt.hash as jest.Mock).mockResolvedValueOnce('hashed-secret');

      const result = await service.createUser(createDto);

      expect(bcrypt.hash).toHaveBeenCalledWith('Secret@123', 'salt');
      expect(result.username).toBe('newtech');
      expect(result.role).toEqual(techRole);
      expect((result as any).passwordHash).toBeUndefined();
    });

    it('throws ConflictException when username or email already exists', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });

      await expect(service.createUser(createDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('throws NotFoundException when target role does not exist', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);
      roleRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.createUser(createDto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateUser & updateUserStatus', () => {
    it('updates profile fields and role when valid', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });
      roleRepo.findOne.mockResolvedValueOnce(adminRole);

      const updated = await service.updateUser(baseUser.id, {
        fullName: 'Updated Name',
        roleId: 1,
        isActive: false,
      });

      expect(updated.fullName).toBe('Updated Name');
      expect(updated.role).toEqual(adminRole);
      expect(updated.isActive).toBe(false);
      expect((updated as any).passwordHash).toBeUndefined();
    });

    it('throws NotFoundException when updating missing user or missing role', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.updateUser('missing-id', { fullName: 'X' }),
      ).rejects.toThrow(NotFoundException);

      userRepo.findOne.mockResolvedValueOnce({ ...baseUser });
      roleRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.updateUser(baseUser.id, { roleId: 999 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('toggles user active status and throws NotFoundException if missing', async () => {
      userRepo.findOne.mockResolvedValueOnce({ ...baseUser, isActive: true });
      const res = await service.updateUserStatus(baseUser.id, false);
      expect(res.isActive).toBe(false);
      expect((res as any).passwordHash).toBeUndefined();

      userRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.updateUserStatus('missing-id', true),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAllUsers & findAllRoles', () => {
    it('lists users without passwordHash and lists roles ordered by id', async () => {
      userRepo.find.mockResolvedValueOnce([{ ...baseUser }]);
      roleRepo.find.mockResolvedValueOnce([adminRole, techRole]);

      const users = await service.findAllUsers();
      const roles = await service.findAllRoles();

      expect(users).toHaveLength(1);
      expect((users[0] as any).passwordHash).toBeUndefined();
      expect(roles).toEqual([adminRole, techRole]);
    });
  });
});

