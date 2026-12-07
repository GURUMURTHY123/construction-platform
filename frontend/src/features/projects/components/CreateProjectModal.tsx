import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { ProjectDto } from '@site/shared';
import { Alert, Button, Modal, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/features/auth/auth-context';
import { describeError } from '../errors';
import type { FieldErrors } from '../forms';
import {
  EMPTY_PROJECT_FORM,
  validateCreate,
  type ProjectFormValues,
  type TeamEntry,
} from '../project-form';
import { useAssignableUsers } from '../queries';
import { ProjectFields } from './ProjectFields';
import { TeamPicker } from './TeamPicker';
import { apiFieldErrors } from '@/lib/api-errors';

/** Mounted only while open, so every opening starts from an empty form. */
export function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [values, setValues] = useState<ProjectFormValues>(EMPTY_PROJECT_FORM);
  const [team, setTeam] = useState<TeamEntry[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Without users:VIEW the people list would 403, so the team field is left out and the server
  // adds the creator on its own.
  const canPickTeam = can('users', 'VIEW');
  const usersQuery = useAssignableUsers(canPickTeam);
  const options = useMemo(
    () => (usersQuery.data ?? []).map((u) => ({ id: u.id, name: u.name, roleKey: u.roleKey })),
    [usersQuery.data],
  );

  const create = useMutation({
    mutationFn: (body: unknown) => api.post<ProjectDto>('/projects', body),
    onSuccess: (project) => {
      void queryClient.invalidateQueries({ queryKey: qk.projects.all });
      toast.success('Project created', `${project.code} · ${project.name}`);
      onClose();
      navigate(`/projects/${project.id}`);
    },
    onError: (error) => {
      const fromServer = apiFieldErrors(error, { fullPath: true });
      setErrors(fromServer);
      setFormError(describeError(error));
      toast.error('Could not create the project', describeError(error));
    },
  });

  // Ignore dismissal while the request is in flight so the result is never lost.
  const close = () => {
    if (!create.isPending) onClose();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    // The same schema the API uses, so most mistakes are caught before a request is made.
    const result = validateCreate(values, canPickTeam ? team : []);
    if (!result.success) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.data);
  };

  return (
    <Modal
      open
      onClose={close}
      title="New project"
      description="Add the basics now. You can plan phases and manage the team afterwards."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="create-project-form" loading={create.isPending}>
            Create project
          </Button>
        </>
      }
    >
      <form id="create-project-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
        {formError && Object.keys(errors).length === 0 && <Alert>{formError}</Alert>}
        <ProjectFields
          values={values}
          errors={errors}
          disabled={create.isPending}
          onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))}
        />
        {canPickTeam && (
          <div>
            <TeamPicker
              label="Team"
              options={options}
              value={team}
              onChange={setTeam}
              disabled={create.isPending || usersQuery.isPending}
            />
            {usersQuery.isError && (
              <p role="alert" className="mt-2 text-sm text-danger-ink">
                Could not load people to add. You can still create the project and add the team
                later.
              </p>
            )}
            {user?.roleKey !== 'ORG_ADMIN' && (
              <p className="mt-2 text-sm text-ink-muted">
                You are added to the team as a manager automatically.
              </p>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
