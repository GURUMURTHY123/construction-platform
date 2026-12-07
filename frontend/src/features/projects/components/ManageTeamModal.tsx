import { useMemo, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ProjectDto, ProjectMemberDto } from '@site/shared';
import { Alert, Button, Modal, Skeleton, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { currentProjectFromConflict, describeError } from '../errors';
import type { TeamEntry } from '../project-form';
import { useAssignableUsers } from '../queries';
import { useProjectCache } from '../use-project-cache';
import { TeamPicker, type TeamOption } from './TeamPicker';

interface ManageTeamModalProps {
  project: ProjectDto;
  /** Current members with names, used for people the user list does not include. */
  members: ProjectMemberDto[];
  onClose: () => void;
}

/** Replaces the whole team in one request (`PUT /projects/:id/team`), guarded by the version. */
export function ManageTeamModal({ project, members, onClose }: ManageTeamModalProps) {
  const toast = useToast();
  const { setProject, invalidateLists, invalidateMembers } = useProjectCache(project.id);
  const usersQuery = useAssignableUsers(true);
  const [team, setTeam] = useState<TeamEntry[]>(() => project.team.map((m) => ({ ...m })));
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  // Everyone assignable, plus current members the list may not contain (for example someone
  // deactivated since), so saving never silently drops a person.
  const options = useMemo<TeamOption[]>(() => {
    const byId = new Map<string, TeamOption>();
    for (const m of members) byId.set(m.userId, { id: m.userId, name: m.name, roleKey: m.roleKey });
    for (const u of usersQuery.data ?? []) {
      byId.set(u.id, { id: u.id, name: u.name, roleKey: u.roleKey });
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [members, usersQuery.data]);

  const save = useMutation({
    mutationFn: () =>
      api.put<ProjectDto>(`/projects/${project.id}/team`, { version: project.version, team }),
    onSuccess: (updated) => {
      setProject(updated);
      void invalidateMembers();
      void invalidateLists();
      toast.success('Team updated');
      onClose();
    },
    onError: (error) => {
      const current = currentProjectFromConflict(error);
      if (current) {
        setProject(current);
        setTeam(current.team.map((m) => ({ ...m })));
        void invalidateMembers();
        setFormError(null);
        setConflict(true);
        return;
      }
      setFormError(describeError(error));
      toast.error('Could not update the team', describeError(error));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setConflict(false);
    setFormError(null);
    save.mutate();
  };

  const close = () => {
    if (!save.isPending) onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      title="Manage team"
      description="Tick your staff who work on this project and choose their role. Contractors join through Contractors → Assign to project."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="manage-team-form" loading={save.isPending}>
            Save team
          </Button>
        </>
      }
    >
      <form id="manage-team-form" onSubmit={submit} className="flex flex-col gap-4">
        {conflict && (
          <Alert tone="warning">
            <strong className="font-semibold">Someone else changed this project.</strong> The list
            below now shows the latest team. Review it and save again.
          </Alert>
        )}
        {formError && <Alert>{formError}</Alert>}
        {usersQuery.isPending ? (
          <div role="status" aria-label="Loading people" className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <>
            {usersQuery.isError && (
              <Alert>
                Could not load the list of people. You can still remove or re-role current members.
              </Alert>
            )}
            <TeamPicker
              label="People"
              options={options}
              value={team}
              onChange={setTeam}
              disabled={save.isPending}
            />
          </>
        )}
      </form>
    </Modal>
  );
}
