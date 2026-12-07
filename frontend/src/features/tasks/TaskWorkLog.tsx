import { useEffect, useState } from 'react';
import { Clock, LogIn, LogOut } from 'lucide-react';
import type { TaskDto } from '@site/shared';
import { Alert, Avatar, Badge, Button, Input, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { apiErrorMessage } from '@/lib/api-errors';
import { formatDate } from '@/lib/format';
import {
  formatMinutes,
  useClockIn,
  useClockOut,
  useForceClockOut,
  useMyOpenSession,
  useWorkLog,
  type WorkSession,
} from './work-log';

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Minutes since `iso`, refreshed every 30 seconds so a running timer stays current. */
function useMinutesSince(iso: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : 0;
}

/**
 * Work log section of the task drawer: clock in when you start on the task and clock out when you
 * stop, so the time spent is recorded per person. You can be clocked in on one task at a time.
 * Managers see who is working now and can clock out someone who forgot.
 */
export function TaskWorkLog({ task }: { task: TaskDto }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const log = useWorkLog(task.id);
  const mine = useMyOpenSession();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const forceOut = useForceClockOut();
  const [note, setNote] = useState('');

  const myOpen = mine.data ?? null;
  const onThisTask = myOpen?.taskId === task.id;
  const runningMinutes = useMinutesSince(onThisTask ? myOpen?.startedAt : undefined);
  const canWork = can('tasks', 'EDIT') && task.status !== 'DONE';
  const sessions = log.data?.sessions ?? [];
  const othersWorking = sessions.filter((s) => s.endedAt === null && s.userId !== user?.id);
  const finished = sessions.filter((s) => s.endedAt !== null);

  const failed = (title: string) => (error: unknown) => toast.error(title, apiErrorMessage(error));

  return (
    <div className="space-y-4">
      {onThisTask && myOpen ? (
        <div className="rounded-control border border-success/30 bg-success-soft p-3 text-sm">
          <p className="flex items-center gap-2 font-medium text-success-ink">
            <span className="size-2 animate-pulse rounded-full bg-success" aria-hidden="true" />
            Clocked in since {timeOf(myOpen.startedAt)} · {formatMinutes(runningMinutes)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              aria-label="Clock-out note"
              placeholder="What was done (optional)"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              className="min-w-0 flex-1"
            />
            <Button
              variant="secondary"
              leadingIcon={<LogOut className="size-4" aria-hidden="true" />}
              loading={clockOut.isPending}
              onClick={() =>
                clockOut.mutate(
                  { taskId: task.id, note },
                  {
                    onSuccess: (session) => {
                      setNote('');
                      toast.success(
                        'Clocked out',
                        `${formatMinutes(session.minutes ?? 0)} logged.`,
                      );
                    },
                    onError: failed('Could not clock out'),
                  },
                )
              }
            >
              Clock out
            </Button>
          </div>
        </div>
      ) : myOpen ? (
        <Alert tone="info">
          You are clocked in on “{myOpen.taskTitle}”. Clock out there before starting this task.
        </Alert>
      ) : (
        canWork && (
          <Button
            leadingIcon={<LogIn className="size-4" aria-hidden="true" />}
            loading={clockIn.isPending}
            onClick={() =>
              clockIn.mutate(task.id, {
                onSuccess: () => toast.success('Clocked in', task.title),
                onError: failed('Could not clock in'),
              })
            }
          >
            Clock in
          </Button>
        )
      )}

      {othersWorking.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-muted uppercase">
            Working now
          </p>
          <ul className="space-y-2">
            {othersWorking.map((session) => (
              <li key={session.id} className="flex items-center gap-3 text-sm">
                <Avatar name={session.userName} size="sm" />
                <span className="min-w-0 flex-1 truncate">
                  {session.userName}{' '}
                  <span className="text-ink-muted">since {timeOf(session.startedAt)}</span>
                </span>
                {can('tasks', 'FULL') && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={forceOut.isPending}
                    onClick={() =>
                      forceOut.mutate(
                        { sessionId: session.id, note: '' },
                        {
                          onSuccess: () => toast.success(`${session.userName} clocked out`),
                          onError: failed('Could not clock them out'),
                        },
                      )
                    }
                  >
                    Clock out
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {log.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : finished.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Clock className="size-4" aria-hidden="true" /> No time logged yet.
        </p>
      ) : (
        <div>
          <p className="mb-2 text-sm text-ink">
            Total logged:{' '}
            <span className="font-semibold">{formatMinutes(log.data?.totalMinutes ?? 0)}</span>
          </p>
          <ul className="divide-y rounded-control border">
            {finished.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SessionRow({ session }: { session: WorkSession }) {
  return (
    <li className="flex items-start gap-3 px-3 py-2 text-sm">
      <Avatar name={session.userName} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate">
          <span className="font-medium">{session.userName}</span>{' '}
          <span className="text-ink-muted">
            {formatDate(session.startedAt)}, {timeOf(session.startedAt)}–
            {session.endedAt ? timeOf(session.endedAt) : ''}
          </span>
        </p>
        {session.note && <p className="text-xs text-ink-muted">{session.note}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="font-medium tabular-nums">{formatMinutes(session.minutes ?? 0)}</span>
        {session.forced && <Badge tone="warning">Clocked out by manager</Badge>}
      </div>
    </li>
  );
}
