import { CheckCheck, ClipboardCheck, Inbox } from 'lucide-react';
import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  type ApprovalStatus,
  type ApprovalType,
} from '@site/shared';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Pagination,
  Select,
  Skeleton,
} from '@/components/ui';
import { pageFrom, type ListState } from '@/features/inventory/list-state';
import { useProjectOptions } from '@/features/inventory/queries';
import { cn } from '@/lib/cn';
import { APPROVAL_STATUS_LABELS, APPROVAL_TYPE_LABELS } from '../labels';
import { useApprovalsQuery } from '../queries';
import { ApprovalCard } from './ApprovalCard';

export type ApprovalView = 'toDecide' | 'requestedByMe' | 'all';

interface ApprovalListProps {
  view: ApprovalView;
  state: ListState;
  /** The approval pinned above the list (`?focus=`) is not repeated in the list. */
  excludeId?: string;
}

const EMPTY_COPY: Record<ApprovalView, { icon: typeof Inbox; title: string; description: string }> =
  {
    toDecide: {
      icon: CheckCheck,
      title: 'You are all caught up',
      description:
        'Nothing is waiting for your decision. New items will appear here as they arrive.',
    },
    requestedByMe: {
      icon: ClipboardCheck,
      title: 'You have not requested anything yet',
      description: 'Material requests, invoices and milestones you submit will be tracked here.',
    },
    all: {
      icon: Inbox,
      title: 'No approvals yet',
      description: 'Approvals from across your projects will be listed here.',
    },
  };

function CardSkeleton() {
  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex gap-2">
          <Skeleton className="h-5 w-28 rounded-full" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-10 w-full" />
      </CardBody>
    </Card>
  );
}

/** One page of approvals for a view, with its filters. All state is in `state` (the URL). */
export function ApprovalList({ view, state, excludeId }: ApprovalListProps) {
  const { values, update } = state;
  const projects = useProjectOptions();
  const approvals = useApprovalsQuery({
    view: view === 'all' ? undefined : view,
    // "To decide" is always pending, so a status filter would only confuse.
    status: view === 'toDecide' ? '' : (values.status ?? ''),
    type: values.type ?? '',
    projectId: values.projectId ?? '',
    page: pageFrom(values.page),
  });

  const hasFilters = Boolean(values.status || values.type || values.projectId);
  const rows = (approvals.data?.data ?? []).filter((approval) => approval.id !== excludeId);
  const empty = EMPTY_COPY[view];
  const EmptyIcon = empty.icon;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {view !== 'toDecide' && (
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by status"
              value={values.status ?? ''}
              onChange={(event) => update({ status: event.target.value })}
            >
              <option value="">All statuses</option>
              {APPROVAL_STATUSES.map((status: ApprovalStatus) => (
                <option key={status} value={status}>
                  {APPROVAL_STATUS_LABELS[status].label}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="w-full sm:w-52">
          <Select
            aria-label="Filter by type"
            value={values.type ?? ''}
            onChange={(event) => update({ type: event.target.value })}
          >
            <option value="">All types</option>
            {APPROVAL_TYPES.map((type: ApprovalType) => (
              <option key={type} value={type}>
                {APPROVAL_TYPE_LABELS[type].label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-56">
          <Select
            aria-label="Filter by project"
            value={values.projectId ?? ''}
            onChange={(event) => update({ projectId: event.target.value })}
          >
            <option value="">All projects</option>
            {projects.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} · {project.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {approvals.isPending ? (
        <div className="space-y-4" role="status" aria-label="Loading approvals">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : approvals.isError ? (
        <div className="rounded-card border bg-surface-raised">
          <ErrorState
            message="The approvals could not be loaded."
            onRetry={() => void approvals.refetch()}
          />
        </div>
      ) : rows.length === 0 && approvals.data.total === 0 ? (
        <div className="rounded-card border bg-surface-raised">
          <EmptyState
            icon={<EmptyIcon className="size-6" />}
            title={hasFilters ? 'No approvals match your filters' : empty.title}
            description={
              hasFilters
                ? 'Try different filters, or clear them to see everything.'
                : empty.description
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => update({ status: '', type: '', projectId: '' })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <ul
            className={cn(
              'space-y-4 transition-opacity',
              approvals.isPlaceholderData && 'opacity-60',
            )}
          >
            {rows.map((approval) => (
              <li key={approval.id}>
                <ApprovalCard approval={approval} />
              </li>
            ))}
          </ul>
          <Pagination
            page={approvals.data.page}
            totalPages={approvals.data.totalPages}
            total={approvals.data.total}
            itemLabel="approvals"
            disabled={approvals.isPlaceholderData}
            onPageChange={(page) => update({ page: String(page) })}
          />
        </>
      )}
    </div>
  );
}
