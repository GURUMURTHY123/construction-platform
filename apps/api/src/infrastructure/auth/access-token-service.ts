import jwt from 'jsonwebtoken';
import type { PermissionMap } from '@site/contracts';
import type { AuthUser } from '../../core/context';
import { unauthorized } from '../../core/errors';

interface Claims {
  sub: string;
  name: string;
  org: string | null;
  roleId: string | null;
  roleKey: string;
  perms: PermissionMap;
  contractorId: string | null;
}

/** Stateless access tokens. Permissions travel in the token; role edits apply at the next refresh. */
export class AccessTokenService {
  constructor(
    private readonly secret: string,
    private readonly ttl: string,
  ) {}

  sign(user: AuthUser): string {
    const claims: Claims = {
      sub: user.id,
      name: user.name,
      org: user.organizationId,
      roleId: user.roleId,
      roleKey: user.roleKey,
      perms: user.permissions,
      contractorId: user.contractorId,
    };
    return jwt.sign(claims, this.secret, { expiresIn: this.ttl as jwt.SignOptions['expiresIn'] });
  }

  verify(token: string): AuthUser {
    try {
      const claims = jwt.verify(token, this.secret) as Claims;
      return {
        id: claims.sub,
        name: claims.name,
        organizationId: claims.org,
        roleId: claims.roleId,
        roleKey: claims.roleKey,
        permissions: claims.perms,
        contractorId: claims.contractorId,
      };
    } catch {
      throw unauthorized('Invalid or expired token');
    }
  }
}
