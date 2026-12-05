import {
  levelAtLeast,
  type AccessLevel,
  type ModuleName,
  type PermissionMap,
} from '@site/contracts';

/** True when the permission map grants at least `level` on `module`. Missing map means no access. */
export function can(
  permissions: Partial<PermissionMap> | null | undefined,
  module: ModuleName,
  level: AccessLevel,
): boolean {
  if (!permissions) return false;
  return levelAtLeast(permissions[module], level);
}
