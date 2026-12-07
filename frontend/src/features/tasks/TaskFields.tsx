import { Lock } from 'lucide-react';
import { TASK_PRIORITIES, type ProjectMemberDto, type TaskDto } from '@site/shared';
import { Badge, Field, Input, Select, Textarea } from '@/components/ui';
import { plural } from '@/lib/format';
import type { DraftErrors, TaskDraft } from './task-form';
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, TASK_STATUS_TONES } from '@/lib/task-labels';
import { useContractorNames, useProjectContractors } from './contractors';

interface TaskFieldsProps {
  task: TaskDto;
  draft: TaskDraft;
  onChange: (patch: Partial<TaskDraft>) => void;
  errors: DraftErrors;
  members: ProjectMemberDto[] | undefined;
  /** Read-only for people who cannot edit fields (viewers and contractors). */
  disabled: boolean;
}

/** The editable fields of a task, plus its read-only status. */
export function TaskFields({ task, draft, onChange, errors, members, disabled }: TaskFieldsProps) {
  const assigneeKnown = !draft.assigneeId || members?.some((m) => m.userId === draft.assigneeId);
  const contractors = useProjectContractors(task.projectId);
  const contractorNames = useContractorNames();
  const contractorKnown =
    !draft.contractorId || contractors.data?.some((c) => c.id === draft.contractorId);
  return (
    <div className="flex flex-col gap-4">
      <Field label="Title" required error={errors.title}>
        <Input
          value={draft.title}
          onChange={(event) => onChange({ title: event.target.value })}
          disabled={disabled}
          maxLength={200}
        />
      </Field>

      <Field label="Description" error={errors.description}>
        <Textarea
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
          disabled={disabled}
          rows={4}
          placeholder={disabled ? 'No description' : 'Add more detail'}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Priority">
          <Select
            value={draft.priority}
            onChange={(event) =>
              onChange({ priority: event.target.value as TaskDraft['priority'] })
            }
            disabled={disabled}
          >
            {TASK_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {TASK_PRIORITY_LABELS[priority]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" error={errors.dueDate}>
          <Input
            type="date"
            value={draft.dueDate}
            onChange={(event) => onChange({ dueDate: event.target.value })}
            disabled={disabled}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assignee" hint="Your team member responsible for it.">
          <Select
            value={draft.assigneeId}
            onChange={(event) => onChange({ assigneeId: event.target.value })}
            disabled={disabled}
          >
            <option value="">Unassigned</option>
            {!assigneeKnown && <option value={draft.assigneeId}>Current assignee</option>}
            {members?.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Contractor"
          hint={
            !disabled && contractors.data?.length === 0
              ? 'No contractor is assigned to this project yet (Contractors → Assign to project).'
              : 'The outside crew doing the work; they see it on their board.'
          }
        >
          <Select
            value={draft.contractorId}
            onChange={(event) => onChange({ contractorId: event.target.value })}
            disabled={disabled}
          >
            <option value="">No contractor</option>
            {!contractorKnown && <option value={draft.contractorId}>Current contractor</option>}
            {contractors.data?.map((contractor) => (
              <option key={contractor.id} value={contractor.id}>
                {contractorNames.get(contractor.id) ?? contractor.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">Status</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TASK_STATUS_TONES[task.status]}>{TASK_STATUS_LABELS[task.status]}</Badge>
          {task.blockedBy.length > 0 && (
            <Badge tone="warning" icon={<Lock aria-hidden="true" className="size-3" />}>
              Blocked by {plural(task.blockedBy.length, 'unfinished task')}
            </Badge>
          )}
        </div>
        <p className="text-sm text-ink-muted">
          Change the status by dragging the card on the board, so dependency rules always apply.
        </p>
      </div>
    </div>
  );
}
