import { Button, Alert, useToast } from '@/components/ui';
import { apiErrorMessage } from '@/lib/api-errors';
import { formatMinutes, useClockOut, useMyOpenSession } from './work-log';

/**
 * "You are clocked in on …" at the top of the Tasks page, so nobody forgets they are still on the
 * clock. Offers the two things they most likely want: open that task, or clock out.
 */
export function ClockedInBanner({
  onOpenTask,
}: {
  onOpenTask: (taskId: string, projectId: string) => void;
}) {
  const toast = useToast();
  const mine = useMyOpenSession();
  const clockOut = useClockOut();
  const session = mine.data;
  if (!session) return null;

  const since = new Date(session.startedAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <Alert
      tone="info"
      className="mb-4"
      title={`You are clocked in on “${session.taskTitle}” since ${since}`}
      action={
        <>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenTask(session.taskId, session.projectId)}
          >
            Open task
          </Button>
          <Button
            size="sm"
            loading={clockOut.isPending}
            onClick={() =>
              clockOut.mutate(
                { taskId: session.taskId, note: '' },
                {
                  onSuccess: (done) =>
                    toast.success('Clocked out', `${formatMinutes(done.minutes ?? 0)} logged.`),
                  onError: (error) => toast.error('Could not clock out', apiErrorMessage(error)),
                },
              )
            }
          >
            Clock out
          </Button>
        </>
      }
    >
      Clock out when you stop, so your time is logged correctly.
    </Alert>
  );
}
