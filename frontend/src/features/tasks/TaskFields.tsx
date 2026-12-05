import { Lock } from 'lucide-react';
import { TASK_PRIORITIES, type ProjectMemberDto, type TaskDto } from '@site/shared';
import { Badge, Field, Input, Select, Textarea } from '@/components/ui';
import { plural } from '@/lib/format';
import { PRIORITY_LABELS, STATUS_LABELS, STATUS_TONES } from './constants';
import type { DraftErrors, TaskDraft } from './task-form';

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
                {PRIORITY_LABELS[priority]}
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

      <Field label="Assignee">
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

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">Status</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONES[task.status]}>{STATUS_LABELS[task.status]}</Badge>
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
