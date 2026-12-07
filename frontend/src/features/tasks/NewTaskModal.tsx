import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createTaskSchema, TASK_PRIORITIES } from '@site/shared';
import type { ProjectMemberDto, TaskDto, TaskPriority } from '@site/shared';
import { Alert, Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { validateInput, type FieldErrors } from '@/lib/forms';
import { TASK_PRIORITY_LABELS } from '@/lib/task-labels';
import { mergeServerTask } from './task-cache';
import { describeTaskError } from './task-errors';
import { createFullTaskRequest } from './tasks-api';
import { useProjectLookup } from '@/lib/project-lookups';
import { useProjectMembers } from './hooks';
import { useContractorNames, useProjectContractors } from './contractors';

interface NewTaskModalProps {
  /** The board's project. Left out (the all-projects board), the form asks which project. */
  projectId?: string;
  /** The project's team, when the caller already has it (contractors are not offered). */
  members?: ProjectMemberDto[];
  onClose: () => void;
  /** Called with the created task, for example to open it in the drawer. */
  onCreated?: (task: TaskDto) => void;
}

const LABELS = {
  projectId: 'Project',
  title: 'Title',
  description: 'Description',
  dueDate: 'Due date',
};

/**
 * The full "New task" form. Tasks always start in To do (status changes only happen by moving the card,
 * so the dependency rules always apply). The form is checked with the same schema the API uses.
 */
export function NewTaskModal({
  projectId: fixedProjectId,
  members: givenMembers,
  onClose,
  onCreated,
}: NewTaskModalProps) {
  const formId = useId();
  const [chosenProjectId, setChosenProjectId] = useState('');
  const projectId = fixedProjectId ?? chosenProjectId;
  // Only projects that are still open can get new tasks.
  const { projects } = useProjectLookup(!fixedProjectId);
  const openProjects = projects.filter(
    (project) => project.status !== 'COMPLETED' && project.status !== 'CANCELLED',
  );
  const membersQuery = useProjectMembers(givenMembers ? undefined : projectId || undefined);
  const members = givenMembers ?? membersQuery.data;
  const contractors = useProjectContractors(projectId || undefined);
  const contractorNames = useContractorNames();
  const toast = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [contractorId, setContractorId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: createFullTaskRequest,
    onSuccess: (task) => {
      // Our own realtime echo is ignored, so put the new card on the board straight away.
      mergeServerTask(queryClient, task);
      toast.success('Task created', task.title);
      onCreated?.(task);
      onClose();
    },
    onError: (error) => {
      const message = describeTaskError(error, 'create');
      setServerError(message.description ?? message.title);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    const input = {
      projectId,
      title,
      description,
      priority,
      // A date input gives "2027-01-31"; send midnight UTC so the day never shifts with the time zone.
      dueDate: dueDate ? `${dueDate}T00:00:00.000Z` : null,
      assigneeId: assigneeId || null,
      contractorId: contractorId || null,
    };
    const result = validateInput(createTaskSchema, input, LABELS);
    if (!result.ok) {
      setErrors(projectId ? result.errors : { ...result.errors, projectId: 'Choose a project' });
      return;
    }
    setErrors({});
    create.mutate({
      projectId,
      title: result.data.title,
      priority,
      ...(result.data.description && { description: result.data.description }),
      ...(assigneeId && { assigneeId }),
      ...(contractorId && { contractorId }),
      ...(input.dueDate && { dueDate: input.dueDate }),
    });
  };

  const assignable = (members ?? [])
    .filter((member) => member.roleKey !== 'CONTRACTOR')
    .map((member) => ({ id: member.userId, name: member.name }));
  // An Organization Admin may take any task even when not on the team (for example a one-person company).
  if (user?.roleKey === 'ORG_ADMIN' && !assignable.some((person) => person.id === user.id)) {
    assignable.unshift({ id: user.id, name: `${user.name} (me)` });
  }

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="New task"
      description="It starts in To do. Drag the card to move it along."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Create task
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {serverError && <Alert>{serverError}</Alert>}
        {!fixedProjectId && (
          <Field label="Project" required error={errors.projectId}>
            <Select
              value={chosenProjectId}
              onChange={(event) => {
                setChosenProjectId(event.target.value);
                // The assignee and contractor must belong to the chosen project.
                setAssigneeId('');
                setContractorId('');
              }}
            >
              <option value="">Choose a project</option>
              {openProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} · {project.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Title" required error={errors.title}>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            autoFocus
          />
        </Field>
        <Field label="Description" error={errors.description}>
          <Textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={4000}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Priority">
            <Select
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
            >
              {TASK_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {TASK_PRIORITY_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assignee" error={errors.assigneeId}>
            <Select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
              <option value="">Unassigned</option>
              {assignable.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date" error={errors.dueDate}>
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Contractor"
          error={errors.contractorId}
          hint={
            projectId && contractors.data?.length === 0
              ? 'No contractor is assigned to this project yet.'
              : 'Optional: the outside crew doing the work.'
          }
        >
          <Select
            value={contractorId}
            onChange={(event) => setContractorId(event.target.value)}
            disabled={!projectId}
          >
            <option value="">No contractor</option>
            {(contractors.data ?? []).map((contractor) => (
              <option key={contractor.id} value={contractor.id}>
                {contractorNames.get(contractor.id) ?? contractor.name}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}
