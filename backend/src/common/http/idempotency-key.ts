import type { Request } from 'express';
import { badRequest } from '../errors';

/**
 * The optional `Idempotency-Key` header: a client-chosen string that makes a retried request act once.
 * Printable characters without spaces, 1 to 255 long (a UUID is ideal).
 */
export function readIdempotencyKey(req: Request): string | undefined {
  const key = req.header('idempotency-key');
  if (key === undefined) return undefined;
  if (!/^[\x21-\x7e]{1,255}$/.test(key)) {
    throw badRequest(
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency-Key must be 1 to 255 printable characters without spaces',
    );
  }
  return key;
}
