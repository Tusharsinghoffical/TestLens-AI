import { describe, expect, it } from 'vitest';
import { AppError, ERROR_HTTP_STATUS } from './errors';

describe('AppError', () => {
  it('maps ErrorCode to HTTP status and serializes cleanly', () => {
    const err = new AppError('FORBIDDEN', 'Access denied', { resource: 'session' });
    expect(err.status).toBe(ERROR_HTTP_STATUS.FORBIDDEN);
    expect(err.status).toBe(403);
    expect(err.toJSON()).toEqual({
      code: 'FORBIDDEN',
      message: 'Access denied',
      details: { resource: 'session' },
    });
  });
});
