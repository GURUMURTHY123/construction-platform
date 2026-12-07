import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, X } from 'lucide-react';
import type { ApprovalDto } from '@site/shared';
import { Avatar, Badge, Button, Card, CardBody, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectLookup } from '@/lib/project-lookups';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatCurrency, formatRelative, plural } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { APPROVAL_STATUS_LABELS, APPROVAL_TYPE_LABELS } from '../labels';
import { DecisionDialog } from './DecisionDialog';
import { HistoryTimeline } from './HistoryTimeline';
import { StageStepper } from './StageStepper';
import { apiErrorMessage } from '@/lib/api-errors';

export interface ApprovalCardProps {
  /** The approval to show. */
  approval: ApprovalDto;
  /** Called after this user's approve or reject succeeded, with the updated approval. */
  onDecided?: (approval: ApprovalDto) => void;
  /**
   * Draws attention to the card and scrolls it into view (used for `/approvals?focus=<id>`).
   * Not needed when embedding the card elsewhere.
   */
  highlighted?: boolean;
}

type Decision = 'APPROVE' | 'REJECT';

/**
 * One approval: what is being asked, its route through the stages, the history so far and, for
 * people who may decide it right now, Approve and Reject.
 *
 * Embedding: render <ApprovalCard approval={dto} onDecided={...} />. The card brings its own data
 * access for deciding and refreshes the affected lists itself; it needs the usual providers
 * (query client, auth, toasts, router).
 */
export function ApprovalCard({ approval, onDecided, highlighted = false }: ApprovalCardProps) {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const projects = useProjectLookup();
  const historyId = useId();
  const articleRef = useRef<HTMLElement>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (highlighted) articleRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [highlighted]);

  // The API enforces all of this too; checking here only hides buttons that would be refused.
  const stage = approval.stages[approval.currentStage];
  const roleMayDecide =
    user !== null &&
    stage !== undefined &&
    (user.roleKey === 'ORG_ADMIN' || stage.approverRoles.includes(user.roleKey));
  const canDecide =
    approval.status === 'PENDING' &&
    can('approvals', 'EDIT') &&
    user?.id !== approval.requestedBy &&
    roleMayDecide;

  // A decision can change the thing being approved (a material request, an invoice, a milestone),
  // so every list that shows those is refreshed, not just approvals.
  const refreshRelated = () => {
    for (const key of [
      qk.approvals.all,
      qk.materialRequests.all,
      qk.materials.all,
      qk.invoices.all,
      qk.projects.all,
      qk.budgets.all,
      qk.dashboard.all,
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };

  const decide = useMutation({
    mutationFn: (input: { decision: Decision; comment: string | undefined }) =>
      api.post<ApprovalDto>(`/approvals/${approval.id}/decision`, input),
    onSuccess: (updated, input) => {
      toast.success(
        input.decision === 'APPROVE' ? 'Approved' : 'Rejected',
        updated.status === 'PENDING'
          ? 'It has moved on to the next stage.'
          : `"${updated.title}" is now ${updated.status.toLowerCase()}.`,
      );
      setDecision(null);
      refreshRelated();
      onDecided?.(updated);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === 'APPROVAL_ALREADY_DECIDED') {
          toast.error('Someone already decided this', 'The latest status is shown now.');
          setDecision(null);
          refreshRelated();
          return;
        }
        if (error.code === 'SELF_APPROVAL') {
          setServerError('You cannot decide an approval you requested yourself.');
          return;
        }
        if (error.code === 'NOT_AN_APPROVER') {
          setServerError('Your role is not allowed to decide this stage.');
          return;
        }
        if (error.status === 404) {
          toast.error(
            'This approval is no longer available',
            'It may have been removed or you lost access.',
          );
          setDecision(null);
          refreshRelated();
          return;
        }
      }
      setServerError(
        apiErrorMessage(error, {}, 'The decision could not be saved. Please try again.'),
      );
    },
  });

  const openDialog = (next: Decision) => {
    setServerError(null);
    setDecision(next);
  };

  const type = APPROVAL_TYPE_LABELS[approval.type];
  const status = APPROVAL_STATUS_LABELS[approval.status];
  const project = approval.projectId ? projects.byId.get(approval.projectId) : undefined;
  const titleId = `${historyId}-title`;

  return (
    <article
      ref={articleRef}
      id={`approval-${approval.id}`}
      aria-labelledby={titleId}
      className="scroll-mt-24"
    >
      <Card
        className={cn(
          'transition-shadow',
          highlighted && 'border-brand ring-2 ring-brand shadow-raised',
        )}
      >
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={type.tone}>{type.label}</Badge>
                <Badge tone={status.tone}>{status.label}</Badge>
                {project && (
                  <span className="font-mono text-xs text-ink-muted" title={project.name}>
                    {project.code}
                  </span>
                )}
              </div>
              <h3 id={titleId} className="mt-2.5 text-base font-semibold text-ink">
                {approval.title}
              </h3>
              {approval.description && (
                <p className="mt-1 text-sm text-ink-muted">{approval.description}</p>
              )}
            </div>
            {approval.amount !== null && (
              <p className="text-xl font-semibold tracking-tight text-ink tabular-nums">
                {formatCurrency(approval.amount)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-sm text-ink-muted">
            <Avatar name={approval.requestedByName} size="sm" />
            <p>
              Requested by <span className="font-medium text-ink">{approval.requestedByName}</span>{' '}
              · <time dateTime={approval.createdAt}>{formatRelative(approval.createdAt)}</time>
            </p>
          </div>

          <StageStepper
            stages={approval.stages}
            currentStage={approval.currentStage}
            status={approval.status}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <button
              type="button"
              aria-expanded={historyOpen}
              aria-controls={historyOpen ? historyId : undefined}
              onClick={() => setHistoryOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-control text-sm font-medium text-ink-muted hover:text-ink"
            >
              <ChevronDown
                className={cn('size-4 transition-transform', historyOpen && 'rotate-180')}
                aria-hidden="true"
              />
              {historyOpen
                ? 'Hide history'
                : `Show history (${plural(approval.history.length, 'entry', 'entries')})`}
            </button>
            {canDecide && (
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  disabled={decide.isPending}
                  leadingIcon={<X className="size-4" />}
                  onClick={() => openDialog('REJECT')}
                >
                  Reject
                </Button>
                <Button
                  disabled={decide.isPending}
                  leadingIcon={<Check className="size-4" />}
                  onClick={() => openDialog('APPROVE')}
                >
                  Approve
                </Button>
              </div>
            )}
          </div>

          {historyOpen && (
            <div id={historyId} className="border-t pt-4">
              <HistoryTimeline history={approval.history} />
            </div>
          )}
        </CardBody>
      </Card>

      {decision && (
        <DecisionDialog
          decision={decision}
          title={approval.title}
          submitting={decide.isPending}
          serverError={serverError}
          onClose={() => setDecision(null)}
          onSubmit={(comment) => decide.mutate({ decision, comment })}
        />
      )}
    </article>
  );
}
