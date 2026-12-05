import { useId, useState, type FormEvent } from 'react';
import { Activity, Send } from 'lucide-react';
import { submitProgressSchema } from '@site/shared';
import type { AssignmentDto } from '@site/shared';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Pagination,
  ProgressBar,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import {
  useAssignmentProgress,
  useContractorAssignments,
  useProjectLookup,
  useSubmitProgress,
} from '../api';
import { apiErrorMessage, detailNumber } from '../lib/errors';
import { numberOrUndefined, validateInput, type FieldErrors } from '../lib/validation';
import { InlineAlert } from './InlineAlert';

interface ProgressTabProps {
  contractorId: string;
  /** True only when the signed-in user IS this contractor: only they may report progress. */
  canReport: boolean;
}

/** Pick an assignment, read its progress history, and (for the contractor) report new progress. */
export function ProgressTab({ contractorId, canReport }: ProgressTabProps) {
  const assignments = useContractorAssignments(contractorId);
  const { byId } = useProjectLookup();
  const [chosenId, setChosenId] = useState('');
  const [page, setPage] = useState(1);

  const list = assignments.data?.data ?? [];
  // Default to the first active assignment (the one most likely to be reported on).
  const selected =
    list.find((assignment) => assignment.id === chosenId) ??
    list.find((assignment) => assignment.status === 'ACTIVE') ??
    list[0];

  const progress = useAssignmentProgress(selected?.id, page);
  const selectLabel = (assignment: AssignmentDto) => {
    const project = byId.get(assignment.projectId);
    return `${project ? project.code : 'Project'} · ${assignment.scope} (${assignment.percentComplete}%)`;
  };

  if (assignments.isLoading) {
    return (
      <Card className="space-y-3 p-5">
        <p role="status" className="sr-only">
          Loading progress
        </p>
        <Skeleton className="h-10 w-full max-w-md" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </Card>
    );
  }
  if (assignments.isError) {
    return (
      <Card>
        <ErrorState
          title="Could not load assignments"
          message="Check your connection and try again."
          onRetry={() => void assignments.refetch()}
        />
      </Card>
    );
  }
  if (!selected) {
    return (
      <Card>
        <EmptyState
          icon={<Activity className="size-6" />}
          title="Nothing to report on yet"
          description="Progress is reported against an assignment. Once this contractor is assigned to a project, its history appears here."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-4">
          <Field label="Assignment" className="max-w-xl">
            <Select
              value={selected.id}
              onChange={(event) => {
                setChosenId(event.target.value);
                setPage(1);
              }}
            >
              {list.map((assignment) => (
                <option key={assignment.id} value={assignment.id}>
                  {selectLabel(assignment)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="max-w-xl">
            <p className="mb-1 text-sm text-ink-muted">Reported so far</p>
            <ProgressBar
              label="Reported progress"
              value={selected.percentComplete}
              tone="success"
              showValue
            />
          </div>
        </CardBody>
      </Card>

      {canReport &&
        (selected.status === 'ACTIVE' ? (
          <ProgressForm key={selected.id} assignment={selected} onSubmitted={() => setPage(1)} />
        ) : (
          <InlineAlert tone="info">
            This assignment is {selected.status.toLowerCase()}, so progress can no longer be
            reported on it.
          </InlineAlert>
        ))}

      <Card>
        <CardHeader title="Progress history" description="Newest report first." />
        <CardBody>
          {progress.isLoading ? (
            <div className="space-y-4" aria-busy="true">
              <p role="status" className="sr-only">
                Loading history
              </p>
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : progress.isError || !progress.data ? (
            <ErrorState
              title="Could not load the history"
              message="Check your connection and try again."
              onRetry={() => void progress.refetch()}
            />
          ) : progress.data.data.length === 0 ? (
            <EmptyState
              icon={<Activity className="size-6" />}
              title="No progress reported yet"
              description={
                canReport
                  ? 'Use the form above to report your first update.'
                  : 'The contractor has not reported any progress on this assignment.'
              }
            />
          ) : (
            <>
              <ol className="relative ml-2 space-y-5 border-l border-border pl-6">
                {progress.data.data.map((entry) => (
                  <li key={entry.id} className="relative">
                    {/* The dot sits on the vertical line; its ring matches the card so the line looks cut. */}
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 -left-[30px] size-3 rounded-full bg-brand ring-4 ring-surface-raised"
                    />
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-lg font-semibold text-ink tabular-nums">
                        {entry.percentComplete}%
                      </span>
                      <time dateTime={entry.createdAt} className="text-sm text-ink-muted">
                        {formatDateTime(entry.createdAt)}
                      </time>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-line text-ink">{entry.notes}</p>
                  </li>
                ))}
              </ol>
              {progress.data.totalPages > 1 && (
                <div className="mt-5 border-t pt-4">
                  <Pagination
                    page={progress.data.page}
                    totalPages={progress.data.totalPages}
                    total={progress.data.total}
                    itemLabel="reports"
                    onPageChange={setPage}
                    disabled={progress.isFetching}
                  />
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
}

interface ProgressFormProps {
  assignment: AssignmentDto;
  onSubmitted: () => void;
}

/** A slider and a number box edit the same value; notes are required so the report means something. */
function ProgressForm({ assignment, onSubmitted }: ProgressFormProps) {
  const formId = useId();
  const toast = useToast();
  const submit = useSubmitProgress(assignment.id);
  const [percent, setPercent] = useState(String(assignment.percentComplete));
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    const result = validateInput(
      submitProgressSchema,
      { percentComplete: numberOrUndefined(percent), notes },
      { percentComplete: 'Progress', notes: 'Notes' },
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    submit.mutate(result.data, {
      onSuccess: () => {
        toast.success('Progress reported', `Marked ${result.data.percentComplete}% complete.`);
        setNotes('');
        onSubmitted();
      },
      onError: (error) =>
        setServerError(
          apiErrorMessage(error, {
            // The server decides what the latest figure is, so we can quote it exactly.
            PROGRESS_REGRESSION: (e) =>
              `You already reported ${detailNumber(e, 'current') ?? assignment.percentComplete}%; report the same or a higher figure.`,
            ASSIGNMENT_CLOSED:
              'This assignment is no longer active, so progress cannot be reported.',
          }),
        ),
    });
  };

  return (
    <Card>
      <CardHeader
        title="Report progress"
        description="Share how far the work has come. The figure can stay the same or go up, never down."
      />
      <CardBody>
        <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
          {serverError && <InlineAlert>{serverError}</InlineAlert>}
          <Field label="Percent complete" required error={errors.percentComplete}>
            <div className="flex items-center gap-4">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label="Percent complete slider"
                value={clampPercent(Number(percent))}
                onChange={(event) => setPercent(event.target.value)}
                className="h-2 flex-1 cursor-pointer accent-brand"
              />
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
                className="w-24"
              />
            </div>
          </Field>
          <Field
            label="Notes"
            required
            error={errors.notes}
            hint="What was done since the last report?"
          >
            <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Button
              type="submit"
              loading={submit.isPending}
              leadingIcon={<Send className="size-4" />}
            >
              Submit progress
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
