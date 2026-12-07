import type { UserDto } from '@site/shared';
import type { User } from './users.repository';

/** The only shape in which users leave the API: never the password hash. */
export const toUserDto = (u: User): UserDto => ({
  id: u.id,
  name: u.name,
  email: u.email,
  roleId: u.roleId,
  roleKey: u.roleKey,
  isActive: u.isActive,
  contractorId: u.contractorId,
  passwordSet: u.passwordHash !== null,
  createdAt: u.createdAt.toISOString(),
});
