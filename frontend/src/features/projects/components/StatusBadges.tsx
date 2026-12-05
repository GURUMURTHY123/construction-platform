import type { MilestoneStatus, ProjectStatus } from '@site/shared';
import { Badge } from '@/components/ui';
import {
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUS_TONES,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TONES,
} from '../status';

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge tone={PROJECT_STATUS_TONES[status]}>{PROJECT_STATUS_LABELS[status]}</Badge>;
}

export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  return <Badge tone={MILESTONE_STATUS_TONES[status]}>{MILESTONE_STATUS_LABELS[status]}</Badge>;
}
