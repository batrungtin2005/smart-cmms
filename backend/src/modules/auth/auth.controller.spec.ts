import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AuthController } from './auth.controller';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    login: jest.Mock;
    getProfile: jest.Mock;
    createUser: jest.Mock;
    findAllUsers: jest.Mock;
    updateUser: jest.Mock;
    updateUserStatus: jest.Mock;
    findAllRoles: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    authService = {
      login: jest.fn().mockResolvedValue({ accessToken: 'jwt-token' }),
      getProfile: jest.fn().mockResolvedValue({ id: 'u1', username: 'admin' }),
      createUser: jest.fn().mockResolvedValue({ id: 'u2', username: 'tech1' }),
      findAllUsers: jest.fn().mockResolvedValue([{ id: 'u1' }]),
      updateUser: jest.fn().mockResolvedValue({ id: 'u2', fullName: 'Updated' }),
      updateUserStatus: jest.fn().mockResolvedValue({ id: 'u2', isActive: false }),
      findAllRoles: jest.fn().mockResolvedValue([{ id: 1, name: 'ADMIN' }]),
    };
    controller = new AuthController(authService as any);
  });

  it('delegates login, getProfile, createUser, getUsers, updateUser, updateUserStatus, and getRoles', async () => {
    const loginDto = { username: 'admin', password: 'Password@123' };
    await expect(controller.login(loginDto)).resolves.toEqual({
      accessToken: 'jwt-token',
    });
    expect(authService.login).toHaveBeenCalledWith(loginDto);

    await expect(controller.getProfile({ id: 'u1' })).resolves.toEqual({
      id: 'u1',
      username: 'admin',
    });
    expect(authService.getProfile).toHaveBeenCalledWith('u1');

    const createDto = {
      username: 'tech1',
      email: 'tech1@zentech.vn',
      password: 'Password@123',
      fullName: 'Tech 1',
      roleId: 3,
    };
    await expect(controller.createUser(createDto)).resolves.toEqual({
      id: 'u2',
      username: 'tech1',
    });
    expect(authService.createUser).toHaveBeenCalledWith(createDto);

    await expect(controller.getUsers()).resolves.toEqual([{ id: 'u1' }]);
    expect(authService.findAllUsers).toHaveBeenCalledTimes(1);

    const updateDto = { fullName: 'Updated' };
    await expect(controller.updateUser('u2', updateDto)).resolves.toEqual({
      id: 'u2',
      fullName: 'Updated',
    });
    expect(authService.updateUser).toHaveBeenCalledWith('u2', updateDto);

    await expect(
      controller.updateUserStatus('u2', { isActive: false }),
    ).resolves.toEqual({ id: 'u2', isActive: false });
    expect(authService.updateUserStatus).toHaveBeenCalledWith('u2', false);

    await expect(controller.getRoles()).resolves.toEqual([
      { id: 1, name: 'ADMIN' },
    ]);
    expect(authService.findAllRoles).toHaveBeenCalledTimes(1);
  });

  it('enforces @Roles metadata on protected user management endpoints', () => {
    expect(
      reflector.get<string[]>(ROLES_KEY, AuthController.prototype.createUser),
    ).toEqual(['ADMIN']);
    expect(
      reflector.get<string[]>(ROLES_KEY, AuthController.prototype.getUsers),
    ).toEqual(['ADMIN', 'MAINTENANCE_MANAGER']);
    expect(
      reflector.get<string[]>(ROLES_KEY, AuthController.prototype.updateUser),
    ).toEqual(['ADMIN']);
    expect(
      reflector.get<string[]>(
        ROLES_KEY,
        AuthController.prototype.updateUserStatus,
      ),
    ).toEqual(['ADMIN']);
    expect(
      reflector.get<string[]>(ROLES_KEY, AuthController.prototype.login),
    ).toBeUndefined();
  });
});

