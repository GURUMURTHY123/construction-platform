import type { Request } from 'express';

/** The query string after the route's schema validated and converted it (see `validate`). */
export function validatedQuery<T>(req: Request): T {
  return req.query as unknown as T;
}
