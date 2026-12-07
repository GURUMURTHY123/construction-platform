import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { AccessLevel, ModuleName } from '@site/shared';
import { tokenStore } from '@/lib/api';
import {
  createTestQueryClient,
  errorResponse,
  jsonResponse,
  makeUser,
  mockFetch,
  renderWithProviders,
} from '@/test/utils';
import { AuthProvider } from './AuthProvider';
import { Can, RequireAuth, RequirePermission } from './guards';
import LoginPage, { postLoginRedirect } from './LoginPage';
import { useAuth } from './auth-context';

const STORED_REFRESH_TOKEN = 'r'.repeat(30);

function renderApp(route = '/') {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <PrivatePage />
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function PrivatePage() {
  const { user, can, logout } = useAuth();
  const checks: Array<[ModuleName, AccessLevel]> = [
    ['projects', 'FULL'],
    ['budget', 'FULL'],
    ['budget', 'EDIT'],
    ['budget', 'VIEW'],
  ];
  return (
    <div>
      <h1>Private for {user?.name}</h1>
      {checks.map(([module, level]) => (
        <p key={`${module}-${level}`}>
          {module}:{level}={String(can(module, level))}
        </p>
      ))}
      <button onClick={() => void logout()}>Sign out</button>
    </div>
  );
}

describe('session restore', () => {
  it('restores a session from a stored refresh token without ever showing the login page', async () => {
    const user = makeUser('PROJECT_MANAGER');
    localStorage.setItem('siteops.refreshToken', STORED_REFRESH_TOKEN);
    const fetchMock = mockFetch((url) =>
      url.endsWith('/auth/refresh')
        ? jsonResponse({ accessToken: 'new-access', refreshToken: 'new-refresh', user })
        : jsonResponse(user),
    );

    renderApp('/');

    // While restoring: a loading state, and neither the login form nor the private page.
    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session');
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: 'Private for Asha Rao' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/refresh',
      '/api/v1/auth/me',
    ]);
    expect(tokenStore.getRefreshToken()).toBe('new-refresh');
  });

  it('falls back to the login page when the stored token is rejected', async () => {
    localStorage.setItem('siteops.refreshToken', STORED_REFRESH_TOKEN);
    mockFetch(() => errorResponse(401, 'UNAUTHORIZED', 'Refresh token revoked'));

    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('goes straight to the login page when there is no stored session', () => {
    mockFetch(() => jsonResponse({}));
    renderApp('/');
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('exposes can() that honours access levels', async () => {
    const user = makeUser('PROJECT_MANAGER'); // projects FULL, budget EDIT (not FULL)
    localStorage.setItem('siteops.refreshToken', STORED_REFRESH_TOKEN);
    mockFetch((url) =>
      url.endsWith('/auth/refresh')
        ? jsonResponse({ accessToken: 'a', refreshToken: 'b', user })
        : jsonResponse(user),
    );

    renderApp('/');

    expect(await screen.findByText('projects:FULL=true')).toBeInTheDocument();
    expect(screen.getByText('budget:EDIT=true')).toBeInTheDocument();
    expect(screen.getByText('budget:FULL=false')).toBeInTheDocument();
  });

  it('signs out: calls the API, clears tokens and returns to login', async () => {
    const user = makeUser('PROJECT_MANAGER');
    localStorage.setItem('siteops.refreshToken', STORED_REFRESH_TOKEN);
    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/auth/refresh'))
        return jsonResponse({
          accessToken: 'a',
          refreshToken: 'rotated-refresh-token-value',
          user,
        });
      if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
      return jsonResponse(user);
    });
    renderApp('/');

    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    const logoutCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/auth/logout'))!;
    expect(JSON.parse(String(logoutCall[1]!.body))).toEqual({
      refreshToken: 'rotated-refresh-token-value',
    });
    expect(tokenStore.getRefreshToken()).toBeNull();
  });
});

describe('post-login redirect', () => {
  it('routes organization users away from organizations/platform routes', () => {
    expect(postLoginRedirect(makeUser('ORG_ADMIN'), { pathname: '/organizations' })).toBe('/');
    expect(postLoginRedirect(makeUser('ORG_ADMIN'), { pathname: '/platform' })).toBe('/');
  });

  it('routes super admins to requested platform pages', () => {
    expect(postLoginRedirect(makeUser('SUPER_ADMIN'), { pathname: '/organizations' })).toBe(
      '/organizations',
    );
  });

  it('preserves valid organization routes', () => {
    expect(
      postLoginRedirect(makeUser('ORG_ADMIN'), { pathname: '/projects', search: '?status=ACTIVE' }),
    ).toBe('/projects?status=ACTIVE');
  });
});

describe('login page', () => {
  it('shows "Invalid email or password" for a 401', async () => {
    const user = userEvent.setup();
    mockFetch(() => errorResponse(401, 'INVALID_CREDENTIALS', 'Credentials rejected'));
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), 'pm@apex-builders.test');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('shows the server message for other failures', async () => {
    const user = userEvent.setup();
    mockFetch(() => errorResponse(500, 'INTERNAL', 'The server is having a bad day'));
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), 'pm@apex-builders.test');
    await user.type(screen.getByLabelText('Password'), 'Passw0rd!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The server is having a bad day');
  });

  it('validates the fields before calling the API', async () => {
    const user = userEvent.setup();
    const fetchMock = mockFetch(() => jsonResponse({}));
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs in and shows the protected page', async () => {
    const user = userEvent.setup();
    const sessionUser = makeUser('SITE_ENGINEER', { name: 'Ravi Kumar' });
    const fetchMock = mockFetch(() =>
      jsonResponse({
        accessToken: 'a',
        refreshToken: 'refresh-token-from-login',
        user: sessionUser,
      }),
    );
    renderApp('/login');

    await user.type(screen.getByLabelText('Email'), 'Engineer@Apex-Builders.test');
    await user.type(screen.getByLabelText('Password'), 'Passw0rd!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'Private for Ravi Kumar' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(tokenStore.getRefreshToken()).toBe('refresh-token-from-login'));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      email: 'engineer@apex-builders.test', // trimmed and lower-cased by the shared schema
      password: 'Passw0rd!',
    });
  });

  it('toggles password visibility', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));

    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();
  });

  it('fills the form when a demo account is clicked', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('button', { name: /Super Admin/ }));
    expect(screen.getByLabelText('Email')).toHaveValue('superadmin@platform.test');
    expect(screen.getByLabelText('Password')).toHaveValue('Passw0rd!');

    await user.click(screen.getByRole('tab', { name: 'Summit Constructions' }));
    await user.click(screen.getByRole('button', { name: /Site Engineer/ }));
    expect(screen.getByLabelText('Email')).toHaveValue('engineer@summit-constructions.test');
  });
});

function LocationProbe() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname;
  return <p>login page, from {from ?? 'nowhere'}</p>;
}

describe('route guards', () => {
  it('redirects anonymous visitors to /login and remembers where they were going', () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LocationProbe />} />
        <Route
          path="/projects"
          element={
            <RequireAuth>
              <p>secret</p>
            </RequireAuth>
          }
        />
      </Routes>,
      { route: '/projects' },
    );

    expect(screen.getByText('login page, from /projects')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('renders protected content for a signed-in user', () => {
    renderWithProviders(
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/" element={<p>dashboard</p>} />
        </Route>
      </Routes>,
      { user: makeUser() },
    );

    expect(screen.getByText('dashboard')).toBeInTheDocument();
  });

  it('shows a friendly no-access page when the permission level is too low', () => {
    renderWithProviders(
      <RequirePermission module="budget" level="FULL">
        <p>budget editor</p>
      </RequirePermission>,
      { user: makeUser('PROJECT_MANAGER') }, // budget: EDIT, not FULL
    );

    expect(screen.getByText('You do not have access to this page')).toBeInTheDocument();
    expect(screen.queryByText('budget editor')).not.toBeInTheDocument();
  });

  it('renders the content when the permission level is enough', () => {
    renderWithProviders(
      <RequirePermission module="budget" level="VIEW">
        <p>budget viewer</p>
      </RequirePermission>,
      { user: makeUser('PROJECT_MANAGER') },
    );

    expect(screen.getByText('budget viewer')).toBeInTheDocument();
  });

  it('<Can> shows children or the fallback inline', () => {
    renderWithProviders(
      <>
        <Can module="projects" level="FULL">
          <button>Delete project</button>
        </Can>
        <Can module="projects" level="FULL" fallback={<span>read only</span>}>
          <button>Archive</button>
        </Can>
      </>,
      { user: makeUser('SITE_ENGINEER') }, // projects: VIEW
    );

    expect(screen.queryByRole('button', { name: 'Delete project' })).not.toBeInTheDocument();
    expect(screen.getByText('read only')).toBeInTheDocument();
  });
});
