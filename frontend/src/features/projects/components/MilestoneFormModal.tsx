import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  createMilestoneSchema,
  type MilestoneDto,
  type PhaseDto,
  type ProjectDto,
} from '@site/shared';
import { Alert, Button, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDay, toDateInput } from '../dates';
import { describeError } from '../errors';
import { validateWith, type FieldErrors } from '../forms';
import { useProjectCache } from '../use-project-cache';
import { apiFieldErrors } from '@/lib/api-errors';

interface MilestoneFormModalProps {
  project: ProjectDto;
  phases: PhaseDto[];
  /** Phase pre-selected when adding from a phase card. */
  defaultPhaseId?: string;
  /** Present when editing; absent when adding. */
  milestone?: MilestoneDto;
  onClose: () => void;
}

export function MilestoneFormModal({
  project,
  phases,
  defaultPhaseId,
  milestone,
  onClose,
}: MilestoneFormModalProps) {
  const toast = useToast();
  const { invalidatePlan } = useProjectCache(project.id);
  const [phaseId, setPhaseId] = useState(
    milestone?.phaseId ?? defaultPhaseId ?? phases[0]?.id ?? '',
  );
  const [name, setName] = useState(milestone?.name ?? '');
  const [dueDate, setDueDate] = useState(milestone ? toDateInput(milestone.dueDate) : '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: { phaseId: string; name: string; dueDate: Date }) =>
      milestone
        ? api.patch<MilestoneDto>(`/milestones/${milestone.id}`, body)
        : api.post<MilestoneDto>(`/projects/${project.id}/milestones`, body),
    onSuccess: async () => {
      await invalidatePlan();
      toast.success(milestone ? 'Milestone updated' : 'Milestone added');
      onClose();
    },
    onError: (error) => {
      setErrors(apiFieldErrors(error, { fullPath: true }));
      setFormError(describeError(error));
      toast.error('Could not save the milestone', describeError(error));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const result = validateWith(createMilestoneSchema, { phaseId, name, dueDate });
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    save.mutate(result.data);
  };

  const close = () => {
    if (!save.isPending) onClose();
  };

  const range = `${formatDay(project.startDate)} – ${formatDay(project.expectedEndDate)}`;

  return (
    <Modal
      open
      onClose={close}
      title={milestone ? 'Edit milestone' : 'Add milestone'}
      description={`The project runs ${range}. Keep the due date inside that window.`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="milestone-form" loading={save.isPending}>
            {milestone ? 'Save milestone' : 'Add milestone'}
          </Button>
        </>
      }
    >
      <form id="milestone-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && Object.keys(errors).length === 0 && <Alert>{formError}</Alert>}
        <Field label="Phase" required error={errors.phaseId}>
          <Select
            value={phaseId}
            onChange={(event) => setPhaseId(event.target.value)}
            disabled={save.isPending}
          >
            {phases.map((phase) => (
              <option key={phase.id} value={phase.id}>
                {phase.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Name" required error={errors.name}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            autoComplete="off"
            disabled={save.isPending}
            placeholder="e.g. Slab poured and cured"
            data-autofocus
          />
        </Field>
        <Field label="Due date" required error={errors.dueDate}>
          <Input
            type="date"
            value={dueDate}
            min={toDateInput(project.startDate)}
            max={toDateInput(project.expectedEndDate)}
            onChange={(event) => setDueDate(event.target.value)}
            disabled={save.isPending}
          />
        </Field>
      </form>
    </Modal>
  );
}
