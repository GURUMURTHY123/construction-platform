import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Package } from 'lucide-react';
import type { RoleKey } from '@site/shared';
import { installMatchMedia, makeSocketValue, makeUser, renderWithProviders } from '@/test/utils';
import { AppShell } from './AppShell';
import { NotificationBell } from './NotificationBell';
import { Sidebar } from './Sidebar';
import { NAVIGATION, visibleNavigation } from './navigation';
import { UserMenu } from './UserMenu';
import { ConnectionIndicator } from './ConnectionIndicator';
import { ThemeToggle } from './ThemeToggle';

function linkNames() {
  return screen.getAllByRole('link').map((link) => link.textContent);
}

function renderSidebar(role: RoleKey) {
  return renderWithProviders(<Sidebar />, { user: makeUser(role) });
}

describe('Sidebar navigation', () => {
  it('shows an organization admin every organization-level module but not Organizations', () => {
    renderSidebar('ORG_ADMIN');

    expect(linkNames()).toEqual([
      'Dashboard',
      'Projects',
      'My tasks',
      'Inventory',
      'Approvals',
      'Documents',
      'Contractors',
      'Invoices',
      'Budget',
      'Users & Roles',
      'Audit log',
    ]);
  });

  it('hides everything a contractor cannot access', () => {
    renderSidebar('CONTRACTOR'); // projects, tasks, their contractor profile, invoices, documents

    expect(linkNames()).toEqual([
      'Dashboard',
      'Projects',
      'My tasks',
      'Documents',
      'Contractors',
      'Invoices',
    ]);
    expect(screen.queryByRole('link', { name: 'Budget' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
  });

  it('shows Organizations only to the super admin', () => {
    renderSidebar('SUPER_ADMIN');

    expect(linkNames()).toEqual(['Dashboard', 'Organizations']);
  });

  it('drops group headings that end up empty', () => {
    renderSidebar('SITE_ENGINEER');

    expect(screen.queryByRole('heading', { name: 'Administration' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Operations' })).toBeInTheDocument();
  });

  it('marks the current page', () => {
    renderWithProviders(<Sidebar />, { user: makeUser('ORG_ADMIN'), route: '/projects' });

    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it('renders custom entries from the navigation data', () => {
    const groups = [
      {
        label: 'Extras',
        items: [
          {
            label: 'Stock',
            to: '/stock',
            icon: Package,
            module: 'inventory' as const,
            level: 'EDIT' as const,
          },
        ],
      },
    ];
    const { unmount } = renderWithProviders(<Sidebar groups={groups} />, {
      user: makeUser('SITE_ENGINEER'),
    });
    expect(screen.getByRole('link', { name: 'Stock' })).toBeInTheDocument();
    unmount();

    renderWithProviders(<Sidebar groups={groups} />, { user: makeUser('CONTRACTOR') });
    expect(screen.queryByRole('link', { name: 'Stock' })).not.toBeInTheDocument();
  });
});

describe('visibleNavigation', () => {
  it('defaults the required level to VIEW and keeps items without a module', () => {
    const groups = visibleNavigation(NAVIGATION, (module) => module === 'projects');
    expect(groups.flatMap((group) => group.items.map((item) => item.label))).toEqual([
      'Dashboard',
      'Projects',
    ]);
  });
});

describe('AppShell', () => {
  function renderShell(role: RoleKey = 'PROJECT_MANAGER') {
    return renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<p>Page content</p>} />
          <Route path="projects" element={<p>Projects content</p>} />
        </Route>
      </Routes>,
      { user: makeUser(role) },
    );
  }

  it('has a skip link that targets the main landmark', () => {
    renderShell();

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  });

  it('shows the sidebar inline on desktop widths', () => {
    installMatchMedia((query) => query.includes('min-width: 768px'));
    renderShell();

    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close navigation' })).not.toBeInTheDocument();
  });

  it('on mobile, opens navigation in a drawer from the hamburger and closes it on Escape', async () => {
    const user = userEvent.setup();
    renderShell(); // matchMedia defaults to "not desktop"
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();

    const hamburger = screen.getByRole('button', { name: 'Open navigation' });
    await user.click(hamburger);
    const drawer = screen.getByRole('dialog', { name: 'Navigation' });
    expect(within(drawer).getByRole('link', { name: 'Projects' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hamburger).toHaveFocus();
  });

  it('closes the mobile drawer after choosing a link', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'Open navigation' }));

    await user.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Projects' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Projects content')).toBeInTheDocument();
  });
});

describe('Topbar pieces', () => {
  it('shows the user name, role label and a sign out action in the user menu', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UserMenu />, { user: makeUser('SITE_ENGINEER', { name: 'Ravi Kumar' }) });

    await user.click(screen.getByRole('button', { name: /Account menu for Ravi Kumar/ }));

    expect(screen.getByText('Site Engineer')).toBeInTheDocument();
    expect(screen.getByText('Your organization')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('closes the user menu with Escape', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UserMenu />, { user: makeUser() });
    await user.click(screen.getByRole('button', { name: /Account menu/ }));

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('labels the notification bell with the unread count and caps large numbers', () => {
    const { rerender } = renderWithProviders(<NotificationBell unreadCount={3} />);
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    rerender(<NotificationBell unreadCount={250} />);
    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('has no badge when everything is read', () => {
    renderWithProviders(<NotificationBell unreadCount={0} onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('describes the realtime connection state', () => {
    renderWithProviders(<ConnectionIndicator />, {
      socket: makeSocketValue({ connectionState: 'disconnected' }),
    });
    expect(screen.getByRole('status')).toHaveTextContent('Live updates offline');
  });
});

describe('theme toggle', () => {
  it('switches the theme on <html> and remembers the choice', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ThemeToggle />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('siteops.theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('starts from the saved theme, ahead of the system preference', () => {
    localStorage.setItem('siteops.theme', 'light');
    installMatchMedia((query) => query.includes('prefers-color-scheme: dark'));

    renderWithProviders(<ThemeToggle />);

    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });

  it('follows the system preference when nothing is saved', () => {
    installMatchMedia((query) => query.includes('prefers-color-scheme: dark'));

    renderWithProviders(<ThemeToggle />);

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('still toggles when localStorage is blocked', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    renderWithProviders(<ThemeToggle />);

    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('tracks system changes until the user picks a theme', () => {
    let dark = false;
    const media = installMatchMedia(
      (query) => query.includes('prefers-color-scheme: dark') && dark,
    );
    renderWithProviders(<ThemeToggle />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    dark = true;
    act(() => media.trigger());

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});
