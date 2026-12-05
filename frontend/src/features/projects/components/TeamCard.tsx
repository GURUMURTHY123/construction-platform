import { useState } from 'react';
import { Users } from 'lucide-react';
import { ROLE_LABELS, type ProjectDto, type RoleKey } from '@site/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectMembers } from '../queries';
import { PROJECT_ROLE_LABELS, isClosedStatus } from '../status';
import { ManageTeamModal } from './ManageTeamModal';

export function TeamCard({ project }: { project: ProjectDto }) {
  const { can } = useAuth();
  const membersQuery = useProjectMembers(project.id);
  const [managing, setManaging] = useState(false);

  // Picking people needs the user list, so the button also requires users:VIEW.
  const canManage = can('projects', 'FULL') && can('users', 'VIEW');
  const members = membersQuery.data ?? [];

  return (
    <Card>
      <CardHeader
        title="Team"
        description={membersQuery.data ? `${members.length} on this project` : undefined}
        actions={
          canManage && (
            <Button
              variant="secondary"
              size="sm"
              disabled={membersQuery.isPending || isClosedStatus(project.status)}
              title={
                isClosedStatus(project.status) ? 'Closed projects cannot be changed' : undefined
              }
              onClick={() => setManaging(true)}
            >
              Manage team
            </Button>
          )
        }
      />
      {membersQuery.isPending ? (
        <CardBody className="flex flex-col gap-3" role="status" aria-label="Loading team">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </CardBody>
      ) : membersQuery.isError ? (
        <ErrorState
          title="Could not load the team"
          message="Check your connection and try again."
          onRetry={() => void membersQuery.refetch()}
        />
      ) : members.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title="No one on this team yet"
          description={canManage ? 'Use "Manage team" to add people.' : 'A manager can add people.'}
        />
      ) : (
        <ul className="divide-y divide-border">
          {members.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 px-5 py-3">
              <Avatar name={member.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{member.name}</p>
                <p className="truncate text-xs text-ink-muted">
                  {ROLE_LABELS[member.roleKey as RoleKey] ?? member.roleKey}
                </p>
              </div>
              <Badge tone={member.projectRole === 'MANAGER' ? 'brand' : 'neutral'}>
                {PROJECT_ROLE_LABELS[member.projectRole]}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {managing && membersQuery.data && (
        <ManageTeamModal project={project} members={members} onClose={() => setManaging(false)} />
      )}
    </Card>
  );
}
