import { Field, Input, Textarea } from '@/components/ui';
import type { FieldErrors } from '../forms';
import type { ProjectFormValues } from '../project-form';

interface ProjectFieldsProps {
  values: ProjectFormValues;
  errors: FieldErrors;
  onChange: (field: keyof ProjectFormValues, value: string) => void;
  disabled?: boolean;
  /** False when the viewer cannot see budgets: the field is left out entirely. */
  showBudget?: boolean;
}

/** The inputs shared by the "New project" and "Edit project" dialogs. */
export function ProjectFields({
  values,
  errors,
  onChange,
  disabled,
  showBudget = true,
}: ProjectFieldsProps) {
  const bind = (field: keyof ProjectFormValues) => ({
    value: values[field],
    disabled,
    onChange: (event: { target: { value: string } }) => onChange(field, event.target.value),
  });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" required error={errors.name} className="sm:col-span-2">
        <Input {...bind('name')} maxLength={120} autoComplete="off" data-autofocus />
      </Field>
      <Field label="Description" error={errors.description} className="sm:col-span-2">
        <Textarea {...bind('description')} rows={3} maxLength={2000} />
      </Field>
      <Field label="Address" required error={errors['location.address']}>
        <Input {...bind('address')} maxLength={200} autoComplete="off" />
      </Field>
      <Field label="City" required error={errors['location.city']}>
        <Input {...bind('city')} maxLength={80} autoComplete="off" />
      </Field>
      {showBudget && (
        <Field label="Budget (INR)" required error={errors.budget} className="sm:col-span-2">
          <Input {...bind('budget')} type="number" inputMode="decimal" min={0} step="0.01" />
        </Field>
      )}
      <Field label="Start date" required error={errors.startDate}>
        <Input {...bind('startDate')} type="date" />
      </Field>
      <Field label="Expected end date" required error={errors.expectedEndDate}>
        <Input {...bind('expectedEndDate')} type="date" min={values.startDate || undefined} />
      </Field>
    </div>
  );
}
