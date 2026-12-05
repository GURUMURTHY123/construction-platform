import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, LogOut } from 'lucide-react';
import { ROLE_LABELS, type RoleKey } from '@site/contracts';
import { Avatar, Button } from '@/components/ui';
import { useDismiss } from '@/lib/hooks';
import { useAuth } from '@/features/auth/auth-context';

interface UserMenuProps {
  /** Placeholder until organization names are loaded from the API. */
  organizationName?: string;
}

export function UserMenu({ organizationName }: UserMenuProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  useDismiss(containerRef, open, () => setOpen(false));

  if (!user) return null;

  const roleLabel = ROLE_LABELS[user.roleKey as RoleKey] ?? user.roleKey;
  const organization =
    organizationName ?? (user.organizationId ? 'Your organization' : 'Platform administration');

  const signOut = async () => {
    setSigningOut(true);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="user-menu-panel"
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-10 items-center gap-2 rounded-control px-1.5 transition-colors hover:bg-surface-sunken sm:pr-2"
      >
        <Avatar name={user.name} size="sm" />
        <span className="hidden max-w-32 truncate text-sm font-medium text-ink sm:block">
          {user.name}
        </span>
        <ChevronDown aria-hidden="true" className="hidden size-4 text-ink-muted sm:block" />
      </button>

      {open && (
        <div
          id="user-menu-panel"
          className="absolute right-0 z-40 mt-2 w-72 animate-pop-in rounded-card border bg-surface-raised p-2 shadow-raised"
        >
          <div className="flex items-center gap-3 px-2 py-2.5">
            <Avatar name={user.name} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
              <p className="truncate text-xs text-ink-muted">{user.email}</p>
            </div>
          </div>
          <dl className="mx-2 mb-2 space-y-1.5 rounded-control bg-surface-sunken px-3 py-2.5 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Role</dt>
              <dd className="font-medium text-ink">{roleLabel}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="flex items-center gap-1 text-ink-muted">
                <Building2 aria-hidden="true" className="size-3.5" />
                Workspace
              </dt>
              <dd className="truncate font-medium text-ink">{organization}</dd>
            </div>
          </dl>
          <Button
            variant="ghost"
            fullWidth
            loading={signingOut}
            onClick={signOut}
            leadingIcon={<LogOut className="size-4" />}
            className="justify-start"
          >
            Sign out
          </Button>
        </div>
      )}
    </div>
  );
}
