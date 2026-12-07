import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TaskWorkLogDto, WorkSessionDto } from '@site/shared';
import { useInvalidateOnEvents } from '@/features/realtime/hooks';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/** A running or finished session, as the API returns it. */
export type WorkSession = WorkSessionDto;

const MINE_KEY = ['work-sessions', 'mine'] as const;
const workLogKey = (taskId: string) => [...qk.tasks.detail(taskId), 'work-log'] as const;

/** A task's time log (every session and the total of the finished ones). */
export function useWorkLog(taskId: string) {
  return useQuery({
    queryKey: workLogKey(taskId),
    queryFn: ({ signal }) => api.get<TaskWorkLogDto>(`/tasks/${taskId}/work-log`, { signal }),
  });
}

/** The signed-in person's running session anywhere, or null (the API answers 204 then). */
export function useMyOpenSession(enabled = true) {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: async ({ signal }) =>
      (await api.get<WorkSession | undefined>('/work-sessions/mine/open', { signal })) ?? null,
    enabled,
  });
}

/** Clocking in or out changes the log, the task (status, "on site" marker) and "my session". */
function useRefreshAfterClock() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: qk.tasks.all });
    void queryClient.invalidateQueries({ queryKey: MINE_KEY });
  };
}

export function useClockIn() {
  const refresh = useRefreshAfterClock();
  return useMutation({
    mutationFn: (taskId: string) => api.post<WorkSession>(`/tasks/${taskId}/clock-in`),
    onSettled: refresh,
  });
}

export function useClockOut() {
  const refresh = useRefreshAfterClock();
  return useMutation({
    mutationFn: ({ taskId, note }: { taskId: string; note: string }) =>
      api.post<WorkSession>(`/tasks/${taskId}/clock-out`, { note }),
    onSettled: refresh,
  });
}

/** A manager clocks out someone who forgot. */
export function useForceClockOut() {
  const refresh = useRefreshAfterClock();
  return useMutation({
    mutationFn: ({ sessionId, note }: { sessionId: string; note: string }) =>
      api.post<WorkSession>(`/work-sessions/${sessionId}/force-clock-out`, { note }),
    onSettled: refresh,
  });
}

/** Someone else clocking in or out shows up live (the board marker, the log, my reminder). */
export function useClockEvents(): void {
  useInvalidateOnEvents(['task.clockedIn', 'task.clockedOut'], [qk.tasks.all, MINE_KEY], {
    delayMs: 300,
  });
}

/** "1 h 35 min" / "12 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
