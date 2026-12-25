import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let statusMock: jest.Mock;
  let jsonMock: jest.Mock;

  const createHost = (url = '/api/v1/test'): ArgumentsHost =>
    ({
      switchToHttp: () => ({
        getResponse: () => ({
          status: statusMock,
        }),
        getRequest: () => ({ url }),
      }),
    }) as unknown as ArgumentsHost;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    jsonMock = jest.fn();
    statusMock = jest.fn().mockReturnValue({ json: jsonMock });
  });

  it('formats BadRequestException with array validation messages', () => {
    const exception = new BadRequestException({
      message: ['username must be a string', 'password is too short'],
      error: 'Bad Request',
    });

    filter.catch(exception, createHost('/api/v1/auth/login'));

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 400,
        message: 'username must be a string, password is too short',
        path: '/api/v1/auth/login',
        timestamp: expect.any(String),
      }),
    );
  });

  it('preserves string HttpException message and optional errors array', () => {
    filter.catch(
      new HttpException(
        { message: 'Batch invalid', errors: [{ row: 2, reason: 'Bad value' }] },
        HttpStatus.UNPROCESSABLE_ENTITY,
      ),
      createHost('/api/v1/reading-imports'),
    );

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 422,
        message: 'Batch invalid',
        errors: [{ row: 2, reason: 'Bad value' }],
      }),
    );

    filter.catch(new HttpException('Forbidden resource', 403), createHost());
    expect(statusMock).toHaveBeenLastCalledWith(403);
    expect(jsonMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 403,
        message: 'Forbidden resource',
      }),
    );
  });

  it('handles generic Error and unknown thrown values as 500 Internal Server Error', () => {
    filter.catch(new Error('Database connection lost'), createHost());
    expect(statusMock).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 500,
        message: 'Database connection lost',
      }),
    );

    filter.catch('unexpected-string', createHost());
    expect(statusMock).toHaveBeenLastCalledWith(500);
    expect(jsonMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 500,
        message: 'Internal server error',
      }),
    );
  });
});

