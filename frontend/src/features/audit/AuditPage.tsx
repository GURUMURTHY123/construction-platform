import { ScrollText } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { usePageTitle } from '@/components/layout/page-title';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { useUserOptions } from '@/features/users';
import { useUrlState } from '@/lib/url-state';
import { useAuditLogs, useProjectOptions } from './api';
import { AUDIT_COLUMN_COUNT, AuditRow } from './components/AuditRow';
import { AUDIT_ACTIONS, RESOURCE_TYPES, actionLabel, resourceLabel } from './labels';

const PAGE_SIZE = 20;
const FILTER_KEYS = ['type', 'action', 'actor', 'project', 'from', 'to'] as const;

/** Start of the chosen day in the viewer's timezone, as an ISO instant the API understands. */
const startOfDay = (date: string) =>
  date ? new Date(`${date}T00:00:00`).toISOString() : undefined;
/** End of the chosen day, so "to" includes everything that happened on that date. */
const endOfDay = (date: string) =>
  date ? new Date(`${date}T23:59:59.999`).toISOString() : undefined;

export default function AuditPage() {
  usePageTitle('Audit log');
  const { can } = useAuth();
  const url = useUrlState();

  const filters = {
    type: url.get('type'),
    action: url.get('action'),
    actor: url.get('actor'),
    project: url.get('project'),
    from: url.get('from'),
    to: url.get('to'),
  };
  const hasFilters = FILTER_KEYS.some((key) => filters[key]);
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);

  const logs = useAuditLogs({
    page: url.page,
    limit: PAGE_SIZE,
    resourceType: filters.type,
    action: filters.action,
    actorId: filters.actor,
    projectId: filters.project,
    from: startOfDay(filters.from),
    to: endOfDay(filters.to),
  });
  // The people and project lists are conveniences: a role without access simply loses that filter.
  const canPickActor = can('users', 'VIEW');
  const canPickProject = can('projects', 'VIEW');
  const users = useUserOptions(canPickActor);
  const projects = useProjectOptions(canPickProject);

  const clear = () => url.update(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])));
  const rows = logs.data?.data ?? [];

  return (
    <>
      <PageHeader
        title="Audit log"
        description="A record of who changed what, and when. Newest entries first."
      />

      <Card className="mb-6">
        <CardBody>
          <form
            aria-label="Audit filters"
            onSubmit={(event) => event.preventDefault()}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <Field label="Record type">
              <Select
                value={filters.type}
                onChange={(event) => url.update({ type: event.target.value })}
              >
                <option value="">All types</option>
                {RESOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {resourceLabel(type)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Action">
              <Select
                value={filters.action}
                onChange={(event) => url.update({ action: event.target.value })}
              >
                <option value="">All actions</option>
                {AUDIT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {actionLabel(action)}
                  </option>
                ))}
              </Select>
            </Field>
            {canPickActor && (
              <Field label="Person">
                <Select
                  value={filters.actor}
                  onChange={(event) => url.update({ actor: event.target.value })}
                >
                  <option value="">Anyone</option>
                  {users.data?.data.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {canPickProject && (
              <Field label="Project">
                <Select
                  value={filters.project}
                  onChange={(event) => url.update({ project: event.target.value })}
                >
                  <option value="">All projects</option>
                  {projects.data?.data.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="From date">
              <Input
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(event) => url.update({ from: event.target.value })}
              />
            </Field>
            <Field
              label="To date"
              error={invalidRange ? 'The end date is before the start date.' : undefined}
            >
              <Input
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(event) => url.update({ to: event.target.value })}
              />
            </Field>
          </form>
          {hasFilters && (
            <div className="mt-4">
              <Button variant="ghost" size="sm" onClick={clear}>
                Clear filters
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {logs.isError && !logs.data ? (
        <ErrorState
          title="Could not load the audit log"
          message="Check your connection and try again."
          onRetry={() => void logs.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div aria-busy={logs.isFetching} className={logs.isPlaceholderData ? 'opacity-60' : ''}>
            <Table label="Audit log">
              <TableHead>
                <TableRow className="hover:bg-transparent">
                  <TableHeaderCell>Time</TableHeaderCell>
                  <TableHeaderCell>Person</TableHeaderCell>
                  <TableHeaderCell>What happened</TableHeaderCell>
                  <TableHeaderCell>Record</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {logs.isPending ? (
                  <>
                    {Array.from({ length: 6 }, (_, index) => (
                      <TableRow key={index}>
                        {Array.from({ length: AUDIT_COLUMN_COUNT }, (_, cell) => (
                          <TableCell key={cell}>
                            <Skeleton className="h-5 w-full max-w-48" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                    <tr>
                      <td className="sr-only" colSpan={AUDIT_COLUMN_COUNT}>
                        <span role="status">Loading audit log</span>
                      </td>
                    </tr>
                  </>
                ) : rows.length === 0 ? (
                  <TableEmptyRow colSpan={AUDIT_COLUMN_COUNT}>
                    <EmptyState
                      icon={<ScrollText className="size-6" />}
                      title={hasFilters ? 'No entries match these filters' : 'Nothing recorded yet'}
                      description={
                        hasFilters
                          ? 'Try widening the date range or clearing a filter.'
                          : 'Changes to projects, tasks, approvals and more will appear here.'
                      }
                      action={
                        hasFilters ? (
                          <Button variant="secondary" onClick={clear}>
                            Clear filters
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableEmptyRow>
                ) : (
                  rows.map((entry) => <AuditRow key={entry.id} entry={entry} />)
                )}
              </TableBody>
            </Table>
          </div>
          {logs.data && logs.data.total > 0 && (
            <Pagination
              page={logs.data.page}
              totalPages={logs.data.totalPages}
              total={logs.data.total}
              itemLabel="entries"
              disabled={logs.isPlaceholderData}
              onPageChange={(page) => url.update({ page: String(page) }, { push: true })}
            />
          )}
        </div>
      )}
    </>
  );
}
