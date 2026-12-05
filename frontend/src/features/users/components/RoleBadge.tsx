import { ROLE_LABELS, type RoleDto, type RoleKey } from '@site/shared';
import { Badge, type Tone } from '@/components/ui';

const TONES: Record<string, Tone> = {
  SUPER_ADMIN: 'danger',
  ORG_ADMIN: 'brand',
  PROJECT_MANAGER: 'info',
  SITE_ENGINEER: 'success',
  CONTRACTOR: 'warning',
};

/** Human name for a role key: the organization's own name if known, else the system label. */
export function roleLabel(roleKey: string, roles: readonly RoleDto[] | undefined): string {
  return (
    roles?.find((role) => role.key === roleKey)?.name ?? ROLE_LABELS[roleKey as RoleKey] ?? roleKey
  );
}

/** Custom roles have no tone of their own, so they use the neutral one. */
export function RoleBadge({ roleKey, roles }: { roleKey: string; roles?: readonly RoleDto[] }) {
  return <Badge tone={TONES[roleKey] ?? 'neutral'}>{roleLabel(roleKey, roles)}</Badge>;
}
