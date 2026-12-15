import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  const createContext = (user?: any): ExecutionContext =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows access when no roles metadata is defined', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(createContext())).toBe(true);

    reflector.getAllAndOverride.mockReturnValue([]);
    expect(guard.canActivate(createContext())).toBe(true);
  });

  it('throws ForbiddenException when request has no user or no role', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);

    expect(() => guard.canActivate(createContext(undefined))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(createContext({ id: 'u1' }))).toThrow(
      ForbiddenException,
    );
  });

  it('allows access when user.role matches required roles (string or object)', () => {
    reflector.getAllAndOverride.mockReturnValue([
      'ADMIN',
      'MAINTENANCE_MANAGER',
    ]);

    expect(guard.canActivate(createContext({ role: 'ADMIN' }))).toBe(true);
    expect(
      guard.canActivate(createContext({ role: { name: 'MAINTENANCE_MANAGER' } })),
    ).toBe(true);
  });

  it('throws ForbiddenException when user role is not permitted', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);

    expect(() =>
      guard.canActivate(createContext({ role: { name: 'TECHNICIAN' } })),
    ).toThrow(ForbiddenException);
  });
});

