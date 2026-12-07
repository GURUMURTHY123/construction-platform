import type { ReactNode } from 'react';
import type { ProjectDto } from '@site/shared';
import { Card, CardBody, CardHeader, ProgressBar } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { formatCurrency, formatDate, plural } from '@/lib/format';
import { daysBetween, formatDay } from '../dates';
import { useMilestones } from '../queries';
import { ProjectStatusBadge } from './StatusBadges';
import { ProjectContractorsCard } from './ProjectContractorsCard';
import { TeamCard } from './TeamCard';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

export function OverviewTab({ project }: { project: ProjectDto }) {
  const { can } = useAuth();
  const milestones = useMilestones(project.id);
  const done = milestones.data?.filter((m) => m.status === 'COMPLETED').length ?? 0;
  const total = milestones.data?.length ?? 0;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <Card>
          <CardHeader title="About this project" />
          <CardBody>
            {project.description ? (
              <p className="text-sm leading-relaxed whitespace-pre-line text-ink">
                {project.description}
              </p>
            ) : (
              <p className="text-sm text-ink-muted">No description has been added yet.</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Key facts" />
          <CardBody>
            <dl className="grid gap-5 sm:grid-cols-2">
              <Fact label="Status">
                <ProjectStatusBadge status={project.status} />
              </Fact>
              {/* The API leaves the budget out for roles without budget access. */}
              {project.budget !== undefined && (
                <Fact label="Budget">
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(project.budget)}
                  </span>
                </Fact>
              )}
              <Fact label="Start date">{formatDay(project.startDate)}</Fact>
              <Fact label="Expected end">{formatDay(project.expectedEndDate)}</Fact>
              <Fact label="Planned duration">
                {plural(daysBetween(project.startDate, project.expectedEndDate), 'day')}
              </Fact>
              <Fact label="Created">{formatDate(project.createdAt)}</Fact>
              {milestones.data && total > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                    Milestones
                  </dt>
                  <dd className="mt-2">
                    <ProgressBar
                      label="Milestones completed"
                      value={done}
                      max={total}
                      tone="success"
                      showValue
                    />
                    <p className="mt-1 text-xs text-ink-muted">
                      {done} of {plural(total, 'milestone')} completed
                    </p>
                  </dd>
                </div>
              )}
            </dl>
          </CardBody>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        <TeamCard project={project} />
        {can('contractors', 'VIEW') && <ProjectContractorsCard projectId={project.id} />}
      </div>
    </div>
  );
}
