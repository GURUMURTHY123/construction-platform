import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import type { TaskDto } from '@site/shared';
import { Badge, Button, IconButton, Select, useToast } from '@/components/ui';
import { mergeServerTask } from './task-cache';
import { describeTaskError, readCurrentTask } from './task-errors';
import { sameIds } from './task-form';
import { setDependenciesRequest } from './tasks-api';
import { TASK_STATUS_LABELS, TASK_STATUS_TONES } from '@/lib/task-labels';

/** The API accepts at most this many prerequisites per task. */
const MAX_DEPENDENCIES = 20;

interface TaskDependenciesProps {
  task: TaskDto;
  /** Every task of the project: the pool prerequisites are picked from. */
  projectTasks: TaskDto[] | undefined;
  canEdit: boolean;
  /** The server has a newer version of the task; the drawer shows its conflict banner. */
  onConflict: (current: TaskDto) => void;
}

/** Prerequisites: tasks that must be Done before this one can be. Edited as a list, saved in one request. */
export function TaskDependencies({
  task,
  projectTasks,
  canEdit,
  onConflict,
}: TaskDependenciesProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>(task.dependsOn);
  const [error, setError] = useState<string | null>(null);

  const dirty = !sameIds(selected, task.dependsOn);
  // Follow the saved value (a save, or a change by someone else) as long as there are no local edits.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirtyRef.current) setSelected(task.dependsOn);
  }, [task.dependsOn]);

  const save = useMutation<TaskDto, unknown, string[]>({
    mutationFn: (dependsOn) => setDependenciesRequest(task.id, task.version, dependsOn),
    onSuccess: (updated) => {
      mergeServerTask(queryClient, updated);
      setSelected(updated.dependsOn);
      setError(null);
      toast.success('Dependencies saved');
    },
    onError: (failure) => {
      const current = readCurrentTask(failure);
      if (current) {
        onConflict(current);
        return;
      }
      const message = describeTaskError(failure, 'dependencies');
      setError(message.description ? `${message.title}. ${message.description}` : message.title);
    },
  });

  const byId = new Map((projectTasks ?? []).map((candidate) => [candidate.id, candidate]));
  const candidates = (projectTasks ?? []).filter(
    (candidate) => candidate.id !== task.id && !selected.includes(candidate.id),
  );

  return (
    <div className="flex flex-col gap-3">
      {selected.length === 0 ? (
        <p className="text-sm text-ink-muted">
          No prerequisites. This task can be completed at any time.
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Prerequisites">
          {selected.map((id) => {
            const prerequisite = byId.get(id);
            return (
              <li
                key={id}
                className="flex items-center justify-between gap-2 rounded-control border bg-surface-sunken py-1.5 pr-1.5 pl-3"
              >
                <span className="min-w-0 flex-1 truncate text-sm text-ink">
                  {prerequisite?.title ?? 'Task not available to you'}
                </span>
                {prerequisite && (
                  <Badge tone={TASK_STATUS_TONES[prerequisite.status]}>
                    {TASK_STATUS_LABELS[prerequisite.status]}
                  </Badge>
                )}
                {canEdit && (
                  <IconButton
                    aria-label={`Remove prerequisite ${prerequisite?.title ?? ''}`.trim()}
                    icon={<X className="size-4" />}
                    onClick={() => setSelected((list) => list.filter((item) => item !== id))}
                    disabled={save.isPending}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <>
          <Select
            aria-label="Add a prerequisite"
            value=""
            onChange={(event) => {
              if (event.target.value) setSelected((list) => [...list, event.target.value]);
            }}
            disabled={
              save.isPending || selected.length >= MAX_DEPENDENCIES || candidates.length === 0
            }
          >
            <option value="">
              {candidates.length === 0 ? 'No other tasks to add' : 'Add a prerequisite…'}
            </option>
            {candidates.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.title} ({TASK_STATUS_LABELS[candidate.status]})
              </option>
            ))}
          </Select>

          {error && (
            <p role="alert" className="text-sm text-danger-ink">
              {error}
            </p>
          )}

          {dirty && (
            <div className="flex gap-2">
              <Button size="sm" loading={save.isPending} onClick={() => save.mutate(selected)}>
                Save dependencies
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={save.isPending}
                onClick={() => {
                  setSelected(task.dependsOn);
                  setError(null);
                }}
              >
                Reset
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
