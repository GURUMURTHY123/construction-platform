import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, ClipboardList, Plus } from 'lucide-react';
import {
  MATERIAL_REQUEST_STATUSES,
  type MaterialRequestDto,
  type MaterialRequestStatus,
} from '@site/shared';
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatNumber } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { REQUEST_STATUS_LABELS } from '../labels';
import { parsePage, type ListState } from '@/lib/url-state';
import { useProjectLookup } from '@/lib/project-lookups';
import { useRequestsQuery } from '../queries';
import { useJoinProjectRooms } from '@/features/realtime/hooks';
import { RequestMaterialModal } from './RequestMaterialModal';
import { apiErrorMessage } from '@/lib/api-errors';

export const REQUEST_FILTER_KEYS = ['status', 'projectId', 'mine', 'page'] as const;

interface MaterialRequestsPanelProps {
  state: ListState;
  /** Pins the list (and the "Request material" dialog) to one project. */
  fixedProjectId?: string;
  /** Tighter table for use inside another page: no project or decided columns. */
  compact?: boolean;
}

type Confirm = { kind: 'cancel' | 'issue'; request: MaterialRequestDto };

export function RequestStatusBadge({ status }: { status: MaterialRequestStatus }) {
  const { label, tone } = REQUEST_STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** The "decided / issued" cell: the last thing that happened to the request, with its date. */
function OutcomeCell({ request }: { request: MaterialRequestDto }) {
  if (request.issuedAt) return <span>Issued {formatDate(request.issuedAt)}</span>;
  if (request.decidedAt) {
    const verb = request.status === 'CANCELLED' ? 'Cancelled' : 'Decided';
    return (
      <span>
        {verb} {formatDate(request.decidedAt)}
      </span>
    );
  }
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not decided yet</span>
    </>
  );
}

export function MaterialRequestsPanel({
  state,
  fixedProjectId,
  compact = false,
}: MaterialRequestsPanelProps) {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { values, update } = state;
  const projectsQuery = useProjectLookup();
  const [requesting, setRequesting] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const canRequest = can('inventory', 'EDIT') && !user?.contractorId;
  const canManage = can('inventory', 'FULL');

  const projectFilter = fixedProjectId ?? values.projectId ?? '';
  const requests = useRequestsQuery({
    page: parsePage(values.page),
    status: values.status ?? '',
    projectId: projectFilter,
    mine: values.mine === 'true',
  });

  // Events only arrive for project rooms we joined.
  useJoinProjectRooms(fixedProjectId ? [fixedProjectId] : projectsQuery.projects.map((p) => p.id));
  const refreshRequests = () => {
    void queryClient.invalidateQueries({ queryKey: qk.materialRequests.all });
    // Requests reserve and release stock, so the numbers used by the request dialog change too.
    void queryClient.invalidateQueries({ queryKey: qk.materials.all });
  };
  useSocketEvent('materialRequest.created', refreshRequests);
  useSocketEvent('materialRequest.updated', refreshRequests);
  useSocketEvent('material.updated', () =>
    queryClient.invalidateQueries({ queryKey: qk.materials.all }),
  );

  const finish = () => {
    setConfirm(null);
    void queryClient.invalidateQueries({ queryKey: qk.materialRequests.all });
    void queryClient.invalidateQueries({ queryKey: qk.materials.all });
    void queryClient.invalidateQueries({ queryKey: qk.approvals.all });
  };

  const cancel = useMutation({
    mutationFn: (request: MaterialRequestDto) =>
      api.post<MaterialRequestDto>(`/material-requests/${request.id}/cancel`),
    onSuccess: () => {
      toast.success('Request cancelled', 'The reserved stock was released.');
      finish();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        toast.error(
          'This request can no longer be cancelled',
          'It was decided or changed by someone else. The list has been refreshed.',
        );
      } else {
        toast.error('Could not cancel the request', apiErrorMessage(error));
      }
      finish();
    },
  });

  const issue = useMutation({
    mutationFn: (request: MaterialRequestDto) =>
      api.post<MaterialRequestDto>(`/material-requests/${request.id}/issue`),
    onSuccess: (request) => {
      toast.success(
        'Stock issued',
        `${formatNumber(request.quantity)} x ${request.materialName} handed out. The cost is booked to the project budget.`,
      );
      finish();
      void queryClient.invalidateQueries({ queryKey: qk.budgets.all });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'REQUEST_NOT_APPROVED') {
        toast.error(
          'This request is no longer approved',
          'It may already have been issued or cancelled. The list has been refreshed.',
        );
      } else {
        toast.error('Could not issue the stock', apiErrorMessage(error));
      }
      finish();
    },
  });

  const projectCode = (id: string) => projectsQuery.byId.get(id)?.code ?? '—';
  const canCancel = (request: MaterialRequestDto) =>
    (request.status === 'PENDING' &&
      request.requestedBy === user?.id &&
      can('inventory', 'EDIT')) ||
    (canManage && (request.status === 'PENDING' || request.status === 'APPROVED'));

  const rows = requests.data?.data ?? [];
  const hasFilters = Boolean(values.status || values.projectId || values.mine);
  const columns = compact ? 7 : 9;
  const busy = cancel.isPending || issue.isPending;

  const head = (
    <TableHead>
      <tr>
        <TableHeaderCell>Material</TableHeaderCell>
        <TableHeaderCell className="text-right">Quantity</TableHeaderCell>
        {!compact && <TableHeaderCell>Project</TableHeaderCell>}
        <TableHeaderCell>Requested by</TableHeaderCell>
        <TableHeaderCell>Status</TableHeaderCell>
        <TableHeaderCell>Created</TableHeaderCell>
        {!compact && <TableHeaderCell>Decided / issued</TableHeaderCell>}
        <TableHeaderCell>
          <span className="sr-only">Actions</span>
        </TableHeaderCell>
      </tr>
    </TableHead>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-44">
          <Select
            aria-label="Filter by status"
            value={values.status ?? ''}
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {MATERIAL_REQUEST_STATUSES.map((status) => (
              <option key={status} value={status}>
                {REQUEST_STATUS_LABELS[status].label}
              </option>
            ))}
          </Select>
        </div>
        {!fixedProjectId && (
          <div className="w-full sm:w-56">
            <Select
              aria-label="Filter by project"
              value={values.projectId ?? ''}
              onChange={(event) => update({ projectId: event.target.value })}
            >
              <option value="">All projects</option>
              {projectsQuery.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} · {project.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <Checkbox
          label="Mine only"
          checked={values.mine === 'true'}
          onChange={(event) => update({ mine: event.target.checked ? 'true' : '' })}
        />
        {canRequest && (
          <Button
            className="w-full sm:ml-auto sm:w-auto"
            leadingIcon={<Plus className="size-4" />}
            onClick={() => setRequesting(true)}
          >
            Request material
          </Button>
        )}
      </div>

      {requests.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading requests
          </p>
          <Table label="Material requests (loading)" aria-busy="true">
            {head}
            <TableBody>
              {[0, 1, 2, 3].map((row) => (
                <TableRow key={row}>
                  {Array.from({ length: columns }, (_, column) => (
                    <TableCell key={column}>
                      <Skeleton className="h-4 w-full min-w-14" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      ) : requests.isError ? (
        <div className="rounded-card border bg-surface-raised">
          <ErrorState
            message="The material requests could not be loaded."
            onRetry={() => void requests.refetch()}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-card border bg-surface-raised">
          <EmptyState
            icon={<ClipboardList className="size-6" />}
            title={hasFilters ? 'No requests match your filters' : 'No material requests yet'}
            description={
              hasFilters
                ? 'Try a different filter, or clear them to see every request.'
                : canRequest
                  ? 'Request materials for a project and they will be tracked here.'
                  : 'Requests made by your team will be tracked here.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => update({ status: '', projectId: '', mine: '' })}
                >
                  Clear filters
                </Button>
              ) : canRequest ? (
                <Button
                  leadingIcon={<Plus className="size-4" />}
                  onClick={() => setRequesting(true)}
                >
                  Request material
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className={cn('transition-opacity', requests.isPlaceholderData && 'opacity-60')}>
            <Table label="Material requests">
              {head}
              <TableBody>
                {rows.map((request) => (
                  <TableRow key={request.id}>
                    <TableCell>
                      <p className="font-medium">{request.materialName}</p>
                      <p className="font-mono text-xs text-ink-muted">{request.materialSku}</p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(request.quantity)}
                    </TableCell>
                    {!compact && (
                      <TableCell className="font-mono text-xs">
                        {projectCode(request.projectId)}
                      </TableCell>
                    )}
                    <TableCell className="text-ink-muted">{request.requestedByName}</TableCell>
                    <TableCell>
                      <RequestStatusBadge status={request.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-ink-muted">
                      {formatDate(request.createdAt)}
                    </TableCell>
                    {!compact && (
                      <TableCell className="whitespace-nowrap text-ink-muted">
                        <OutcomeCell request={request} />
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="flex items-center justify-end gap-2">
                        {request.status === 'PENDING' && request.approvalId && (
                          <Link
                            to={`/approvals?focus=${request.approvalId}`}
                            className="inline-flex items-center gap-1 text-sm font-medium whitespace-nowrap text-brand-strong underline-offset-2 hover:underline"
                          >
                            View approval
                            <ArrowUpRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        )}
                        {canManage && request.status === 'APPROVED' && (
                          <Button
                            size="sm"
                            aria-label={`Issue stock for ${request.materialName}`}
                            disabled={busy}
                            onClick={() => setConfirm({ kind: 'issue', request })}
                          >
                            Issue stock
                          </Button>
                        )}
                        {canCancel(request) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Cancel request for ${request.materialName}`}
                            disabled={busy}
                            onClick={() => setConfirm({ kind: 'cancel', request })}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={requests.data.page}
            totalPages={requests.data.totalPages}
            total={requests.data.total}
            itemLabel="requests"
            disabled={requests.isPlaceholderData}
            onPageChange={(page) => update({ page: String(page) })}
          />
        </>
      )}

      {requesting && (
        <RequestMaterialModal
          fixedProjectId={fixedProjectId}
          onClose={() => setRequesting(false)}
        />
      )}

      <ConfirmDialog
        open={confirm?.kind === 'cancel'}
        title="Cancel this request?"
        description={
          confirm && (
            <>
              {formatNumber(confirm.request.quantity)} x {confirm.request.materialName}: the
              reserved stock goes back to the shelf.
            </>
          )
        }
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        tone="danger"
        loading={cancel.isPending}
        onConfirm={() => confirm && cancel.mutate(confirm.request)}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === 'issue'}
        title="Issue this stock?"
        description={
          confirm && (
            <>
              {formatNumber(confirm.request.quantity)} x {confirm.request.materialName} leaves the
              warehouse and the cost is booked to the project budget. This cannot be undone.
            </>
          )
        }
        confirmLabel="Issue stock"
        loading={issue.isPending}
        onConfirm={() => confirm && issue.mutate(confirm.request)}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
