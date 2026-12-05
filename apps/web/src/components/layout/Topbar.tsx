import { Menu, Search } from 'lucide-react';
import { IconButton, Input } from '@/components/ui';
import { ConnectionIndicator } from './ConnectionIndicator';
import { NotificationBell } from './NotificationBell';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { useTopbarTitle } from './page-title';

interface TopbarProps {
  /** Opens the mobile navigation drawer. The hamburger only shows on small screens. */
  onOpenNavigation: () => void;
  navigationOpen?: boolean;
  /** Wire to the real unread count when notifications exist. */
  unreadNotifications?: number;
}

export function Topbar({
  onOpenNavigation,
  navigationOpen = false,
  unreadNotifications = 0,
}: TopbarProps) {
  const title = useTopbarTitle();
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-surface-raised/90 px-4 backdrop-blur sm:px-6">
      <IconButton
        aria-label="Open navigation"
        aria-expanded={navigationOpen}
        icon={<Menu className="size-5" />}
        onClick={onOpenNavigation}
        className="md:hidden"
      />
      <p className="min-w-0 flex-1 truncate text-base font-semibold text-ink md:flex-none md:basis-48">
        {title}
      </p>

      <div className="hidden max-w-md flex-1 md:block">
        {/* Placeholder: a later feature wires this to global search. */}
        <Input
          type="search"
          aria-label="Search"
          placeholder="Search projects, tasks, contractors"
          leading={<Search aria-hidden="true" className="size-4" />}
        />
      </div>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <ConnectionIndicator />
        <NotificationBell unreadCount={unreadNotifications} />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
