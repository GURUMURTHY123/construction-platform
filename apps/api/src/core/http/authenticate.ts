import type { RequestHandler } from 'express';
import { unauthorized } from '../errors';

interface TokenVerifier {
  verify(token: string): import('../context').AuthUser;
}

/** Reads the bearer token, verifies it and attaches the caller to the request. */
export const authenticate =
  (tokens: TokenVerifier): RequestHandler =>
  (req, _res, next) => {
    try {
      const header = req.header('authorization');
      if (!header?.startsWith('Bearer ')) throw unauthorized();
      req.user = tokens.verify(header.slice('Bearer '.length));
      next();
    } catch (error) {
      next(error);
    }
  };
