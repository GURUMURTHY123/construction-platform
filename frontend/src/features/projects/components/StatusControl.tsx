import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { PROJECT_TRANSITIONS, type ProjectDto, type ProjectStatus } from '@site/shared';
import { Button, ConfirmDialog, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { useDismiss } from '@/lib/hooks';
import { currentProjectFromConflict, describeError } from '../errors';
import { PROJECT_STATUS_LABELS } from '../status';
import { useProjectCache } from '../use-project-cache';
import { ProjectStatusBadge } from './StatusBadges';

const CONFIRM_TEXT: Record<ProjectStatus, string> = {
  PLANNING: 'The project goes back to the planning stage.',
  ACTIVE: 'Work can begin and the team will see this project as active.',
  ON_HOLD: 'Work is paused. You can resume the project later.',
  COMPLETED:
    'Every milestone must already be completed. A completed project can no longer be edited.',
  CANCELLED: 'A cancelled project can no longer be edited or planned. This cannot be undone.',
};

/** A menu of only the moves the backend allows from the current status, each behind a confirmation. */
export function StatusControl({ project }: { project: ProjectDto }) {
  const toast = useToast();
  const { setProject, invalidateLists } = useProjectCache(project.id);
  const [menuOpen, setMenuOpen] = useState(false);
  const [target, setTarget] = useState<ProjectStatus | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closeMenu = () => setMenuOpen(false);
  useDismiss(menuRef, menuOpen, closeMenu);

  // Move focus into the menu when it opens, so the keyboard can use it straight away.
  useEffect(() => {
    if (menuOpen) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [menuOpen]);

  const change = useMutation({
    mutationFn: (status: ProjectStatus) =>
      api.patch<ProjectDto>(`/projects/${project.id}`, { version: project.version, status }),
    onSuccess: (updated, status) => {
      setProject(updated);
      void invalidateLists();
      toast.success(`Project is now ${PROJECT_STATUS_LABELS[status].toLowerCase()}`);
      setTarget(null);
    },
    onError: (error) => {
      // A 409 carries the server's copy: show it so the next attempt uses the right version.
      const current = currentProjectFromConflict(error);
      if (current) setProject(current);
      toast.error(
        current ? 'Someone else changed this project' : 'Status not changed',
        current
          ? 'We loaded the latest version. Check the status and try again.'
          : describeError(error),
      );
      setTarget(null);
    },
  });

  const transitions = PROJECT_TRANSITIONS[project.status];
  // COMPLETED and CANCELLED are final: nothing to offer.
  if (transitions.length === 0) return null;

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') items[(index + 1) % items.length]?.focus();
    else if (event.key === 'ArrowUp') items[(index - 1 + items.length) % items.length]?.focus();
    else if (event.key === 'Escape') triggerRef.current?.focus();
    else return;
    event.preventDefault();
  };

  return (
    <div ref={menuRef} className="relative">
      <Button
        ref={triggerRef}
        variant="secondary"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        trailingIcon={<ChevronDown className="size-4" />}
      >
        Change status
      </Button>
      {menuOpen && (
        <div
          role="menu"
          aria-label="Change status to"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 z-20 mt-1 w-52 rounded-card border bg-surface-raised p-1 shadow-overlay"
        >
          {transitions.map((status) => (
            <button
              key={status}
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu();
                setTarget(status);
              }}
              className="flex min-h-10 w-full items-center gap-2 rounded-control px-2.5 text-left text-sm text-ink hover:bg-surface-sunken"
            >
              <ProjectStatusBadge status={status} />
            </button>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={target !== null}
        title={target ? `Move to ${PROJECT_STATUS_LABELS[target]}?` : ''}
        description={target ? CONFIRM_TEXT[target] : undefined}
        confirmLabel={target ? `Move to ${PROJECT_STATUS_LABELS[target]}` : 'Confirm'}
        tone={target === 'CANCELLED' ? 'danger' : 'primary'}
        loading={change.isPending}
        onConfirm={() => target && change.mutate(target)}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}
