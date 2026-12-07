import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { createPhaseSchema, type PhaseDto, type ProjectDto } from '@site/shared';
import { Alert, Button, Field, Input, Modal, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDay, toDateInput } from '../dates';
import { describeError } from '../errors';
import { validateWith, type FieldErrors } from '../forms';
import { useProjectCache } from '../use-project-cache';
import { apiFieldErrors } from '@/lib/api-errors';

interface PhaseFormModalProps {
  project: ProjectDto;
  /** Present when editing; absent when adding a phase. */
  phase?: PhaseDto;
  onClose: () => void;
}

export function PhaseFormModal({ project, phase, onClose }: PhaseFormModalProps) {
  const toast = useToast();
  const { invalidatePlan } = useProjectCache(project.id);
  const [name, setName] = useState(phase?.name ?? '');
  const [startDate, setStartDate] = useState(phase ? toDateInput(phase.startDate) : '');
  const [endDate, setEndDate] = useState(phase ? toDateInput(phase.endDate) : '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: { name: string; startDate: Date; endDate: Date }) =>
      phase
        ? api.patch<PhaseDto>(`/phases/${phase.id}`, body)
        : api.post<PhaseDto>(`/projects/${project.id}/phases`, body),
    onSuccess: async () => {
      await invalidatePlan();
      toast.success(phase ? 'Phase updated' : 'Phase added');
      onClose();
    },
    onError: (error) => {
      setErrors(apiFieldErrors(error, { fullPath: true }));
      setFormError(describeError(error));
      toast.error('Could not save the phase', describeError(error));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const result = validateWith(createPhaseSchema, { name, startDate, endDate });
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
  const min = toDateInput(project.startDate);
  const max = toDateInput(project.expectedEndDate);

  return (
    <Modal
      open
      onClose={close}
      title={phase ? 'Edit phase' : 'Add phase'}
      description={`The project runs ${range}. Keep the phase inside that window.`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="phase-form" loading={save.isPending}>
            {phase ? 'Save phase' : 'Add phase'}
          </Button>
        </>
      }
    >
      <form id="phase-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && Object.keys(errors).length === 0 && <Alert>{formError}</Alert>}
        <Field label="Name" required error={errors.name}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoComplete="off"
            disabled={save.isPending}
            placeholder="e.g. Foundation"
            data-autofocus
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" required error={errors.startDate}>
            <Input
              type="date"
              value={startDate}
              min={min}
              max={max}
              onChange={(event) => setStartDate(event.target.value)}
              disabled={save.isPending}
            />
          </Field>
          <Field label="End date" required error={errors.endDate}>
            <Input
              type="date"
              value={endDate}
              min={startDate || min}
              max={max}
              onChange={(event) => setEndDate(event.target.value)}
              disabled={save.isPending}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
