import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  status: number;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * Wraps async Express 4 route handlers so rejected promises forward to next(err)
 * instead of crashing the Node.js process.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function toUtcIso(val: Date | string): string {
  if (val instanceof Date) return val.toISOString();
  return new Date(`${val.replace(' ', 'T')}Z`).toISOString();
}
