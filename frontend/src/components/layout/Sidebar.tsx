import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useAuth } from '@/features/auth/auth-context';
import { Logo } from './Logo';
import { NAVIGATION, visibleNavigation, type NavGroup } from './navigation';

interface SidebarProps {
  /** Always show labels (used inside the mobile drawer). Otherwise labels hide on narrow desktops. */
  expanded?: boolean;
  /** Provide to render a close button (mobile drawer). */
  onClose?: () => void;
  /** Override the nav data (tests). */
  groups?: NavGroup[];
}

export function Sidebar({ expanded = false, onClose, groups = NAVIGATION }: SidebarProps) {
  const { can, user } = useAuth();
  const visible = visibleNavigation(groups, can, user?.organizationId === null);
  // On md the sidebar is an icon rail; from lg up it shows labels. In the drawer it always does.
  const labelClass = expanded ? '' : 'sr-only lg:not-sr-only';

  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b px-4',
          expanded ? 'justify-between' : 'justify-center lg:justify-start',
        )}
      >
        <Logo nameClassName={labelClass} />
        {onClose && (
          <IconButton
            aria-label="Close navigation"
            icon={<X className="size-5" />}
            onClick={onClose}
          />
        )}
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {visible.map((group) => (
          <div key={group.label}>
            <h2
              className={cn(
                'mb-1.5 px-3 text-xs font-semibold tracking-wider text-ink-muted uppercase',
                expanded ? '' : 'hidden lg:block',
              )}
            >
              {group.label}
            </h2>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    title={item.label}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-10 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors',
                        !expanded && 'justify-center lg:justify-start',
                        isActive
                          ? 'bg-brand-soft text-brand-strong'
                          : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
                      )
                    }
                  >
                    <item.icon aria-hidden="true" className="size-5 shrink-0" />
                    <span className={labelClass}>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
