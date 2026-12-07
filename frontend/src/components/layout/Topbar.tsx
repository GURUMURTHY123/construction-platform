import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';
import { IconButton, Input } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { NotificationCenter } from '@/features/notifications';
import { ConnectionIndicator } from './ConnectionIndicator';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { useTopbarTitle } from './page-title';

interface TopbarProps {
  /** Opens the mobile navigation drawer. The hamburger only shows on small screens. */
  onOpenNavigation: () => void;
  navigationOpen?: boolean;
}

export function Topbar({ onOpenNavigation, navigationOpen = false }: TopbarProps) {
  const title = useTopbarTitle();
  const { user } = useAuth();
  const platformUser = user?.organizationId === null;
  const navigate = useNavigate();
  const location = useLocation();
  // On the results page the box starts with the current search, so it can be refined.
  const searchedFor =
    location.pathname === '/search' ? (new URLSearchParams(location.search).get('q') ?? '') : '';
  const [text, setText] = useState(searchedFor);
  // Follow the URL, so refining the search on the results page also updates this box.
  useEffect(() => setText(searchedFor), [searchedFor]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const q = text.trim();
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
  };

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

      {/* Search covers organization data, so platform users (the Super Admin) do not get the box. */}
      {!platformUser && (
        <form role="search" onSubmit={submitSearch} className="hidden max-w-md flex-1 md:block">
          <Input
            type="search"
            aria-label="Search"
            placeholder="Search projects, tasks, contractors, materials"
            value={text}
            onChange={(event) => setText(event.target.value)}
            leading={<Search aria-hidden="true" className="size-4" />}
          />
        </form>
      )}

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        {!platformUser && <ConnectionIndicator />}
        {!platformUser && <NotificationCenter />}
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
