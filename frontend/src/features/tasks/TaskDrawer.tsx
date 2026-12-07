import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import type { ProjectMemberDto, TaskDto } from '@site/shared';
import { Button, ConfirmDialog, Drawer, ErrorState, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useProjectRoom, useSocketEvent } from '@/features/realtime/SocketProvider';
import { ApiError } from '@/lib/api';
import { formatDate, formatRelative } from '@/lib/format';
import { useProjectMembers, useProjectTasks, useTask } from './hooks';
import { isOwnMutation } from './mutation-ids';
import { removeTaskFromCaches, mergeServerTask } from './task-cache';
import { describeTaskError, readCurrentTask } from './task-errors';
import { buildPatch, hasChanges, toDraft, validateDraft, type TaskDraft } from './task-form';
import { TaskAttachments } from './TaskAttachments';
import { TaskComments } from './TaskComments';
import { TaskDependencies } from './TaskDependencies';
import { TaskFields } from './TaskFields';
import { TaskInvoices } from './TaskInvoices';
import { TaskMaterials } from './TaskMaterials';
import { TaskWorkLog } from './TaskWorkLog';
import { deleteTaskRequest, updateTaskRequest } from './tasks-api';
import { isContractorUser } from './task-utils';

interface TaskDrawerProps {
  /** Task to show; the drawer is closed while this is null. */
  taskId: string | null;
  /**
   * Project the task belongs to. Optional: when omitted (the "My tasks" page) it is read from the
   * task once it has loaded.
   */
  projectId?: string;
  onClose: () => void;
  /**
   * Join the project's realtime room while open. The board already is in the room, so only
   * screens without a board (My tasks) need this.
   */
  joinRoom?: boolean;
}

/**
 * Side panel to read and edit one task: fields, dependencies, comments, attachments and delete.
 * What the person sees follows their permissions; the API enforces the same rules.
 */
export function TaskDrawer({ taskId, ...rest }: TaskDrawerProps) {
  if (!taskId) return null;
  // Keyed by task so every task starts with fresh form state.
  return <OpenTaskDrawer key={taskId} taskId={taskId} {...rest} />;
}

function OpenTaskDrawer({
  taskId,
  projectId,
  onClose,
  joinRoom = false,
}: TaskDrawerProps & { taskId: string }) {
  const toast = useToast();
  const taskQuery = useTask(taskId);
  const task = taskQuery.data;
  const resolvedProjectId = task?.projectId ?? projectId;

  useProjectRoom(joinRoom ? resolvedProjectId : undefined);
  const membersQuery = useProjectMembers(resolvedProjectId);
  const projectTasks = useProjectTasks(resolvedProjectId ?? '');

  // Someone else deleted the task while it was open: there is nothing left to edit.
  useSocketEvent<{ id: string; clientMutationId?: string }>('task.deleted', (event) => {
    if (event.payload.id !== taskId || isOwnMutation(event.payload.clientMutationId)) return;
    toast.info('This task was deleted by someone else');
    onClose();
  });

  if (task) {
    return (
      <TaskEditor
        task={task}
        members={membersQuery.data}
        projectTasks={projectTasks.data}
        onClose={onClose}
      />
    );
  }

  const notFound = taskQuery.error instanceof ApiError && taskQuery.error.status === 404;
  return (
    <Drawer open onClose={onClose} title="Task">
      {taskQuery.isError ? (
        <ErrorState
          title={notFound ? 'Task not found' : 'Could not load this task'}
          message={
            notFound
              ? 'It may have been deleted, or you may not have access to it.'
              : 'Check your connection and try again.'
          }
          onRetry={notFound ? undefined : () => void taskQuery.refetch()}
        />
      ) : (
        <div role="status" aria-label="Loading task" className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      )}
    </Drawer>
  );
}

interface TaskEditorProps {
  task: TaskDto;
  members: ProjectMemberDto[] | undefined;
  projectTasks: TaskDto[] | undefined;
  onClose: () => void;
}

function TaskEditor({ task, members, projectTasks, onClose }: TaskEditorProps) {
  const { user, can } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const contractor = isContractorUser(user);
  const canEditFields = can('tasks', 'EDIT') && !contractor;
  const canDelete = can('tasks', 'FULL') && !contractor;

  const [draft, setDraft] = useState<TaskDraft>(() => toDraft(task));
  const [submitted, setSubmitted] = useState(false);
  /** The server's newer copy, set when a save is rejected with 409. */
  const [conflict, setConflict] = useState<TaskDto | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const dirty = hasChanges(task, draft);
  // When the task changes underneath us (our own save, or someone else's edit) and there are no
  // local edits, show the new values. With local edits we keep them: saving will surface a conflict.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirtyRef.current) setDraft(toDraft(task));
  }, [task]);

  const saved = toDraft(task);
  const allErrors = validateDraft(draft);
  // Show a field's error once it has been edited, or after the first save attempt.
  const errors = Object.fromEntries(
    Object.entries(allErrors).filter(
      ([field]) => submitted || draft[field as keyof TaskDraft] !== saved[field as keyof TaskDraft],
    ),
  );

  const save = useMutation<TaskDto, unknown, void>({
    mutationFn: () => updateTaskRequest(task.id, task.version, buildPatch(task, draft)),
    onSuccess: (updated) => {
      mergeServerTask(queryClient, updated);
      setDraft(toDraft(updated));
      setSubmitted(false);
      toast.success('Task saved');
    },
    onError: (failure) => {
      const current = readCurrentTask(failure);
      if (current) {
        setConflict(current);
        return;
      }
      const message = describeTaskError(failure, 'edit');
      toast.error(message.title, message.description);
    },
  });

  const remove = useMutation<void, unknown, void>({
    mutationFn: () => deleteTaskRequest(task.id),
    onSuccess: () => {
      removeTaskFromCaches(queryClient, task.id);
      toast.success('Task deleted', task.title);
      setConfirmingDelete(false);
      onClose();
    },
    onError: (failure) => {
      setConfirmingDelete(false);
      const message = describeTaskError(failure, 'delete');
      toast.error(message.title, message.description);
    },
  });

  const handleSave = () => {
    setSubmitted(true);
    if (Object.keys(allErrors).length > 0) return;
    save.mutate();
  };

  const loadTheirVersion = () => {
    if (!conflict) return;
    mergeServerTask(queryClient, conflict);
    setDraft(toDraft(conflict));
    setConflict(null);
    setSubmitted(false);
  };

  const footer: ReactNode = canEditFields ? (
    <>
      {canDelete && (
        <Button
          variant="ghost"
          className="mr-auto text-danger-ink hover:text-danger-ink"
          leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
          onClick={() => setConfirmingDelete(true)}
        >
          Delete
        </Button>
      )}
      <Button
        variant="secondary"
        disabled={!dirty || save.isPending}
        onClick={() => {
          setDraft(toDraft(task));
          setSubmitted(false);
        }}
      >
        Discard
      </Button>
      <Button loading={save.isPending} disabled={!dirty || conflict !== null} onClick={handleSave}>
        Save changes
      </Button>
    </>
  ) : undefined;

  return (
    <>
      {/* The drawer steps aside while the confirmation is open: two stacked dialogs would fight over
          Escape and the Tab focus trap. Form state lives in this component, so nothing is lost. */}
      <Drawer open={!confirmingDelete} onClose={onClose} title={task.title} footer={footer}>
        <div className="flex flex-col gap-6">
          {conflict && (
            <div
              role="alert"
              className="rounded-control border border-warning/40 bg-warning-soft p-3 text-sm text-warning-ink"
            >
              <p className="font-semibold">This task was changed by someone else</p>
              <p className="mt-0.5">
                Load their version to keep working. Your unsaved edits will be replaced.
              </p>
              <Button size="sm" variant="secondary" className="mt-3" onClick={loadTheirVersion}>
                Load their version
              </Button>
            </div>
          )}

          {!canEditFields && (
            <p className="rounded-control bg-surface-sunken px-3 py-2 text-sm text-ink-muted">
              {contractor
                ? 'You can move your tasks and comment on them. Other changes are made by the project team.'
                : 'You have view-only access to tasks.'}
            </p>
          )}

          <TaskFields
            task={task}
            draft={draft}
            onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
            errors={errors}
            members={members}
            disabled={!canEditFields || save.isPending}
          />

          <p className="text-xs text-ink-muted">
            Created {formatDate(task.createdAt)} · Updated {formatRelative(task.updatedAt)}
          </p>

          <Section title="Dependencies">
            <TaskDependencies
              task={task}
              projectTasks={projectTasks}
              canEdit={canEditFields}
              onConflict={setConflict}
            />
          </Section>

          <Section title="Work log">
            <TaskWorkLog task={task} />
          </Section>

          <Section title="Materials">
            <TaskMaterials task={task} />
          </Section>

          {can('invoices', 'VIEW') && (
            <Section title="Invoices">
              <TaskInvoices task={task} />
            </Section>
          )}

          <Section title="Comments">
            <TaskComments
              taskId={task.id}
              projectId={task.projectId}
              canComment={can('tasks', 'EDIT')}
            />
          </Section>

          <Section title="Attachments">
            <TaskAttachments taskId={task.id} projectId={task.projectId} />
          </Section>
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this task?"
        description={`"${task.title}" and its comments will be removed for everyone. This cannot be undone.`}
        confirmLabel="Delete task"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t pt-5" aria-label={title}>
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}
