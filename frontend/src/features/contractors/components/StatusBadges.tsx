import { Ban, CircleCheck, Clock, KeyRound, ShieldOff } from 'lucide-react';
import type { AssignmentStatus, ContractorStatus } from '@site/shared';
import { Badge, type Tone } from '@/components/ui';

const CONTRACTOR_TONE: Record<ContractorStatus, Tone> = { ACTIVE: 'success', INACTIVE: 'neutral' };
const CONTRACTOR_LABEL: Record<ContractorStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
};

/**
 * Pill showing whether a contractor can be given new work.
 * @param status ACTIVE (green) or INACTIVE (grey).
 */
export function ContractorStatusBadge({ status }: { status: ContractorStatus }) {
  return <Badge tone={CONTRACTOR_TONE[status]}>{CONTRACTOR_LABEL[status]}</Badge>;
}

/** Pill showing whether a contractor can sign in. `hasLogin` comes straight from ContractorDto. */
export function LoginBadge({ hasLogin }: { hasLogin: boolean }) {
  return hasLogin ? (
    <Badge tone="info" icon={<KeyRound className="size-3" aria-hidden="true" />}>
      Has login
    </Badge>
  ) : (
    <Badge tone="neutral" icon={<ShieldOff className="size-3" aria-hidden="true" />}>
      No login
    </Badge>
  );
}

const ASSIGNMENT: Record<AssignmentStatus, { tone: Tone; label: string; icon: typeof Clock }> = {
  ACTIVE: { tone: 'info', label: 'In progress', icon: Clock },
  COMPLETED: { tone: 'success', label: 'Completed', icon: CircleCheck },
  CANCELLED: { tone: 'neutral', label: 'Cancelled', icon: Ban },
};

/** Pill for an assignment's lifecycle: in progress, completed or cancelled. */
export function AssignmentStatusBadge({ status }: { status: AssignmentStatus }) {
  const { tone, label, icon: Icon } = ASSIGNMENT[status];
  return (
    <Badge tone={tone} icon={<Icon className="size-3" aria-hidden="true" />}>
      {label}
    </Badge>
  );
}
