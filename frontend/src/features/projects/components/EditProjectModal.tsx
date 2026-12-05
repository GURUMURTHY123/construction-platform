import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ProjectDto } from '@site/shared';
import { Button, Modal, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { currentProjectFromConflict, describeError, fieldErrorsFromApi } from '../errors';
import type { FieldErrors } from '../forms';
import { formValuesFromProject, validateEdit, type ProjectFormValues } from '../project-form';
import { useProjectCache } from '../use-project-cache';
import { FormAlert } from './FormAlert';
import { ProjectFields } from './ProjectFields';

interface EditProjectModalProps {
  project: ProjectDto;
  /** False when the viewer cannot see budgets, so the field is hidden and never sent. */
  canEditBudget: boolean;
  onClose: () => void;
}

/** Mounted only while open. Sends the project's current `version` so lost updates are caught. */
export function EditProjectModal({ project, canEditBudget, onClose }: EditProjectModalProps) {
  const toast = useToast();
  const { setProject, invalidateLists } = useProjectCache(project.id);
  const [values, setValues] = useState<ProjectFormValues>(() => formValuesFromProject(project));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const save = useMutation({
    mutationFn: (body: unknown) => api.patch<ProjectDto>(`/projects/${project.id}`, body),
    onSuccess: (updated) => {
      setProject(updated);
      void invalidateLists();
      toast.success('Project updated');
      onClose();
    },
    onError: (error) => {
      const current = currentProjectFromConflict(error);
      if (current) {
        // Someone saved first. Show their version in the form; the next save uses its version.
        setProject(current);
        setValues(formValuesFromProject(current));
        setErrors({});
        setFormError(null);
        setConflict(true);
        return;
      }
      setErrors(fieldErrorsFromApi(error));
      setFormError(describeError(error));
      toast.error('Could not save the project', describeError(error));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setConflict(false);
    setFormError(null);
    const result = validateEdit(values, project.version, canEditBudget);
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

  return (
    <Modal
      open
      onClose={close}
      title="Edit project"
      description={`${project.code} · changes are saved for everyone on the team.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="edit-project-form" loading={save.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="edit-project-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
        {conflict && (
          <FormAlert tone="warning">
            <strong className="font-semibold">Someone else changed this project.</strong> The form
            now shows their latest version. Review it and save again if you still want to make
            changes.
          </FormAlert>
        )}
        {formError && !conflict && Object.keys(errors).length === 0 && (
          <FormAlert>{formError}</FormAlert>
        )}
        <ProjectFields
          values={values}
          errors={errors}
          disabled={save.isPending}
          showBudget={canEditBudget}
          onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
        />
      </form>
    </Modal>
  );
}
