import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { TaskDto, TaskStatus } from '@site/shared';
import { Button, Input, useToast } from '@/components/ui';
import { mergeServerTask } from './task-cache';
import { describeTaskError } from './task-errors';
import { validateTitle } from './task-form';
import { createTaskRequest, moveTaskRequest } from './tasks-api';
import { TASK_STATUS_LABELS } from '@/lib/task-labels';

interface QuickAddTaskProps {
  projectId: string;
  /** Column the new task should end up in. */
  status: TaskStatus;
}

interface CreateResult {
  task: TaskDto;
  moveError: unknown;
}

/**
 * "+ Add task" at the bottom of a column. The API always creates tasks in TODO, so for any other
 * column we create first and then move; if the move fails the task still exists, in To do.
 */
export function QuickAddTask({ projectId, status }: QuickAddTaskProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const label = TASK_STATUS_LABELS[status];

  const create = useMutation<CreateResult, unknown, string>({
    mutationFn: async (value) => {
      const created = await createTaskRequest(projectId, value);
      if (status === 'TODO') return { task: created, moveError: null };
      try {
        // No neighbours: the server puts the card at the end of the target column.
        const moved = await moveTaskRequest({
          taskId: created.id,
          version: created.version,
          fromStatus: created.status,
          status,
          position: created.position,
        });
        return { task: moved, moveError: null };
      } catch (moveError) {
        return { task: created, moveError };
      }
    },
    onSuccess: ({ task, moveError }) => {
      mergeServerTask(queryClient, task);
      setTitle('');
      setError(null);
      if (moveError) {
        const message = describeTaskError(moveError, 'move');
        toast.error(`Created in To do, but not moved to ${label}`, message.description);
      } else {
        toast.success('Task added', task.title);
      }
      // Stay open so several tasks can be typed in a row.
      inputRef.current?.focus();
    },
    onError: (failure) => {
      const message = describeTaskError(failure, 'create');
      setError(message.description ?? message.title);
    },
  });

  const close = () => {
    setOpen(false);
    setTitle('');
    setError(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = validateTitle(title);
    setError(problem);
    if (!problem) create.mutate(title.trim());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      // Keep Escape from also closing a surrounding dialog.
      event.stopPropagation();
      close();
    }
  };

  if (!open) {
    return (
      <Button
        variant="ghost"
        size="sm"
        fullWidth
        className="justify-start"
        leadingIcon={<Plus aria-hidden="true" className="size-4" />}
        onClick={() => setOpen(true)}
        aria-label={`Add task to ${label}`}
      >
        Add task
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
      <Input
        ref={inputRef}
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Task title"
        aria-label={`New task title in ${label}`}
        invalid={Boolean(error)}
        disabled={create.isPending}
        maxLength={200}
      />
      {error && (
        <p role="alert" className="text-xs text-danger-ink">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={create.isPending}>
          Add
        </Button>
        <Button variant="ghost" size="sm" onClick={close} disabled={create.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
