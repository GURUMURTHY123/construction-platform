import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, HardHat, Lock, Mail, ShieldCheck, Users, Boxes } from 'lucide-react';
import { loginSchema } from '@site/shared';
import { Button, Field, IconButton, Input } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { usePageTitle } from '@/components/layout/page-title';
import { DemoAccounts } from './DemoAccounts';
import { DEMO_PASSWORD } from './demo-accounts';
import { FullPageLoader } from './FullPageLoader';
import { LoginArt } from './LoginArt';
import { useAuth } from './auth-context';

type FieldErrors = { email?: string; password?: string };

interface RedirectSource {
  pathname?: string;
  search?: string;
}

export function postLoginRedirect(
  user: import('@site/shared').SessionUser | null,
  from: RedirectSource | undefined,
): string {
  if (!user) return '/';
  const pathname = from?.pathname;

  if (user.organizationId === null) {
    if (pathname?.startsWith('/organizations') || pathname?.startsWith('/platform')) {
      return `${pathname}${from?.search ?? ''}`;
    }
    return '/platform';
  }

  if (pathname?.startsWith('/organizations') || pathname?.startsWith('/platform')) return '/';
  return pathname && pathname !== '/login' ? `${pathname}${from?.search ?? ''}` : '/';
}

const HIGHLIGHTS = [
  { icon: Boxes, text: 'Track materials, requests and approvals across every site' },
  { icon: Users, text: 'Give contractors and engineers exactly the access they need' },
  { icon: ShieldCheck, text: 'Every organization stays completely separate and audited' },
];

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Invalid email or password';
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}

export default function LoginPage() {
  usePageTitle('Sign in');
  const { status, login, user } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const redirectTo = postLoginRedirect(user, from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to={redirectTo} replace />;

  const fillDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setFieldErrors({});
    setFormError(null);
    passwordRef.current?.focus();
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') errors.email ??= 'Enter a valid email address';
        if (issue.path[0] === 'password') errors.password ??= 'Enter your password';
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
      // The redirect happens on the next render, when status becomes "authenticated".
    } catch (error) {
      setFormError(messageFor(error));
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel: always dark, regardless of theme. */}
      <aside className="relative hidden overflow-hidden bg-hero text-hero-ink lg:flex lg:flex-col lg:justify-between lg:p-12">
        <LoginArt />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-control bg-brand text-brand-ink">
            <HardHat aria-hidden="true" className="size-6" />
          </span>
          <span className="text-xl font-semibold tracking-tight">SiteOps</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
            Run every site, contractor and budget from one calm workspace.
          </h2>
          <ul className="mt-8 space-y-4">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-hero-ink-muted">
                <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-hero-ink-muted">Construction operations platform</p>
      </aside>

      <main id="main-content" className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-control bg-brand text-brand-ink">
              <HardHat aria-hidden="true" className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink">SiteOps</span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
          <p className="mt-1 text-sm text-ink-muted">Sign in to continue to your workspace.</p>

          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            {formError && (
              <div
                role="alert"
                className="rounded-control border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger-ink"
              >
                {formError}
              </div>
            )}

            <Field label="Email" error={fieldErrors.email}>
              <Input
                type="email"
                name="email"
                autoComplete="username"
                inputMode="email"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                leading={<Mail aria-hidden="true" className="size-4" />}
              />
            </Field>

            <Field label="Password" error={fieldErrors.password}>
              <Input
                ref={passwordRef}
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                leading={<Lock aria-hidden="true" className="size-4" />}
                trailing={
                  <IconButton
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    icon={showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    onClick={() => setShowPassword((current) => !current)}
                  />
                }
              />
            </Field>

            <Button type="submit" size="lg" fullWidth loading={submitting}>
              {submitting ? 'Signing in' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-8">
            <DemoAccounts onSelect={fillDemoAccount} />
          </div>
        </div>
      </main>
    </div>
  );
}
