import { useQueryClient } from '@tanstack/react-query';
import { Link2Off, X } from 'lucide-react';
import { Badge, Button, PageHeader, Skeleton, Tabs, type TabItem } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { useUrlListState } from '@/features/inventory/list-state';
import { useProjectOptions } from '@/features/inventory/queries';
import { useJoinProjectRooms } from '@/features/inventory/realtime';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { qk } from '@/lib/query-keys';
import { ApprovalCard } from './components/ApprovalCard';
import { ApprovalList } from './components/ApprovalList';
import { WorkflowsPanel } from './components/WorkflowsPanel';
import { useApprovalQuery, useApprovalsQuery } from './queries';

const URL_KEYS = ['tab', 'status', 'type', 'projectId', 'page', 'focus'] as const;

/**
 * The approval an email or another screen linked to (`?focus=<id>`). It may be on any page of any
 * tab, so it is fetched on its own and pinned above the list, highlighted and scrolled into view.
 */
function FocusedApproval({ id, onDismiss }: { id: string; onDismiss: () => void }) {
  const approval = useApprovalQuery(id);

  if (approval.isPending) {
    return <Skeleton className="mb-4 h-48 w-full" />;
  }
  if (approval.isError) {
    return (
      <div
        role="status"
        className="mb-4 flex items-center justify-between gap-3 rounded-card border bg-surface-raised px-4 py-3 text-sm text-ink-muted"
      >
        <span className="inline-flex items-center gap-2">
          <Link2Off className="size-4" aria-hidden="true" />
          The approval you opened is no longer available.
        </span>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    );
  }
  return (
    <section aria-label="Linked approval" className="mb-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink-muted">Linked approval</p>
        <Button
          size="sm"
          variant="ghost"
          leadingIcon={<X className="size-4" />}
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
      <ApprovalCard approval={approval.data} highlighted />
    </section>
  );
}

export default function ApprovalsPage() {
  usePageTitle('Approvals');
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { values, update } = useUrlListState(URL_KEYS);
  const projects = useProjectOptions();

  const canDecide = can('approvals', 'EDIT');
  const canConfigure = can('approvals', 'FULL');

  // New and updated approvals arrive for project rooms only, so join every project we can see.
  useJoinProjectRooms(projects.projects.map((project) => project.id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.approvals.all });
  useSocketEvent('approval.created', refresh);
  useSocketEvent('approval.updated', refresh);

  // A badge on "To decide" so waiting work is visible from any tab. Page size 1: only `total` matters.
  const waiting = useApprovalsQuery(
    { view: 'toDecide', status: '', type: '', projectId: '', page: 1, limit: 1 },
    canDecide,
  );
  const waitingCount = waiting.data?.total ?? 0;

  const focusId = values.focus ?? '';
  const state = { values, update };
  const exclude = focusId || undefined;

  // People who cannot decide have nothing in "To decide", so it is hidden for them.
  const tabs: TabItem[] = [
    ...(canDecide
      ? [
          {
            id: 'toDecide',
            label: (
              <span className="inline-flex items-center gap-2">
                To decide
                {waitingCount > 0 && (
                  <Badge tone="warning">
                    {waitingCount}
                    <span className="sr-only"> waiting</span>
                  </Badge>
                )}
              </span>
            ),
            content: <ApprovalList view="toDecide" state={state} excludeId={exclude} />,
          },
        ]
      : []),
    {
      id: 'mine',
      label: 'My requests',
      content: <ApprovalList view="requestedByMe" state={state} excludeId={exclude} />,
    },
    ...(canDecide
      ? [
          {
            id: 'all',
            label: 'All',
            content: <ApprovalList view="all" state={state} excludeId={exclude} />,
          },
        ]
      : []),
    ...(canConfigure ? [{ id: 'workflows', label: 'Workflows', content: <WorkflowsPanel /> }] : []),
  ];

  const defaultTab = canDecide ? 'toDecide' : 'mine';
  const tab = tabs.find((item) => item.id === values.tab)?.id ?? defaultTab;

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Review what is waiting for you, follow your own requests and set how sign-off works."
      />
      {focusId && <FocusedApproval id={focusId} onDismiss={() => update({ focus: '' })} />}
      <Tabs
        label="Approval sections"
        items={tabs}
        value={tab}
        // A new tab starts with clean filters; `focus` is left in place until dismissed.
        onChange={(id) => update({ tab: id, status: '', type: '', projectId: '' })}
      />
    </>
  );
}
