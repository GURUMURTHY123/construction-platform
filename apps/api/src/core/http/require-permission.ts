import { levelAtLeast } from '@site/contracts';
import type { AccessLevel, ModuleName } from '@site/contracts';
import type { RequestHandler } from 'express';
import { forbidden, unauthorized } from '../errors';

/** Allows the request when the caller's access level for `module` is at least `level`. */
export const requirePermission =
  (module: ModuleName, level: AccessLevel): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!levelAtLeast(req.user.permissions[module], level)) return next(forbidden());
    next();
  };
