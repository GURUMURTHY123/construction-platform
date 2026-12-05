import { useId, useState, type FormEvent } from 'react';
import { createAssignmentSchema } from '@site/shared';
import type { ContractorDto } from '@site/shared';
import { Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import { useCreateAssignment, useProjectLookup } from '../api';
import { apiErrorMessage } from '../lib/errors';
import {
  numberOrUndefined,
  textOrUndefined,
  validateInput,
  type FieldErrors,
} from '../lib/validation';
import { InlineAlert } from './InlineAlert';

const LABELS = {
  projectId: 'Project',
  scope: 'Scope of work',
  agreedCost: 'Agreed cost',
  startDate: 'Start date',
  endDate: 'End date',
};

interface AssignmentFormModalProps {
  contractor: ContractorDto;
  onClose: () => void;
}

/** "Assign to project": gives the contractor a scope of work on a project at an agreed cost. */
export function AssignmentFormModal({ contractor, onClose }: AssignmentFormModalProps) {
  const formId = useId();
  const toast = useToast();
  const create = useCreateAssignment(contractor.id);
  const { projects, isLoading: projectsLoading } = useProjectLookup();
  const [values, setValues] = useState({
    projectId: '',
    scope: '',
    agreedCost: '',
    startDate: '',
    endDate: '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const set = (key: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  // Work cannot be assigned on a finished project, so do not offer them.
  const openProjects = projects.filter(
    (project) => project.status !== 'COMPLETED' && project.status !== 'CANCELLED',
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);

    const result = validateInput(
      createAssignmentSchema,
      {
        projectId: values.projectId || undefined,
        scope: values.scope,
        agreedCost: numberOrUndefined(values.agreedCost),
        startDate: textOrUndefined(values.startDate),
        endDate: textOrUndefined(values.endDate),
      },
      LABELS,
    );
    const fieldErrors: FieldErrors = result.ok ? {} : { ...result.errors };
    if (values.startDate && values.endDate && values.endDate < values.startDate) {
      fieldErrors.endDate = 'End date must be on or after the start date';
    }
    if (!result.ok || Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    create.mutate(result.data, {
      onSuccess: () => {
        toast.success('Assigned to project', `${contractor.name} now has this work.`);
        onClose();
      },
      onError: (error) =>
        setServerError(
          apiErrorMessage(error, {
            ASSIGNMENT_EXISTS:
              'This contractor already has this scope of work on that project. Change the scope or choose another project.',
            CONTRACTOR_INACTIVE:
              'This contractor is inactive. Reactivate them before assigning new work.',
            PROJECT_CLOSED: 'That project is closed, so no new work can be assigned on it.',
            NOT_FOUND: 'That project or contractor could not be found. Refresh and try again.',
          }),
        ),
    });
  };

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="Assign to project"
      description={`Give ${contractor.name} a scope of work and an agreed cost.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Assign
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {serverError && <InlineAlert className="sm:col-span-2">{serverError}</InlineAlert>}
        <Field label="Project" required error={errors.projectId} className="sm:col-span-2">
          <Select
            value={values.projectId}
            onChange={(e) => set('projectId', e.target.value)}
            disabled={projectsLoading}
          >
            <option value="">{projectsLoading ? 'Loading projects…' : 'Select a project'}</option>
            {openProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} · {project.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Scope of work" required error={errors.scope} className="sm:col-span-2">
          <Textarea
            rows={3}
            value={values.scope}
            onChange={(e) => set('scope', e.target.value)}
            placeholder="Wiring and fixtures for floors 1 to 4"
          />
        </Field>
        <Field
          label="Agreed cost"
          required
          error={errors.agreedCost}
          hint={
            values.agreedCost && Number(values.agreedCost) > 0
              ? formatCurrency(Number(values.agreedCost))
              : 'The most you will pay for this work in total.'
          }
          className="sm:col-span-2"
        >
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={values.agreedCost}
            onChange={(e) => set('agreedCost', e.target.value)}
          />
        </Field>
        <Field label="Start date" error={errors.startDate}>
          <Input
            type="date"
            value={values.startDate}
            onChange={(e) => set('startDate', e.target.value)}
          />
        </Field>
        <Field label="End date" error={errors.endDate}>
          <Input
            type="date"
            value={values.endDate}
            onChange={(e) => set('endDate', e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
