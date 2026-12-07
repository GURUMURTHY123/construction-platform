import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleCheck, HardHat } from 'lucide-react';
import { passwordSchema } from '@site/shared';
import { Alert, Button, Card, CardBody } from '@/components/ui';
import { PasswordField } from '@/components/forms/PasswordField';
import { usePageTitle } from '@/components/layout/page-title';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';

/**
 * Public page behind a one-time setup link: the person chooses their own password, then signs in.
 * The token in the URL is the only proof of identity, so the page needs no session.
 */
export default function SetupPasswordPage() {
  usePageTitle('Set your password');
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const checked = passwordSchema.safeParse(password);
    const nextErrors = {
      password: checked.success ? undefined : checked.error.issues[0]?.message,
      confirm: confirm === password ? undefined : 'The two passwords do not match',
    };
    setErrors(nextErrors);
    if (nextErrors.password || nextErrors.confirm) return;

    setSubmitting(true);
    try {
      await api.post('/auth/setup-password', { token, password }, { auth: false });
      setDone(true);
    } catch (error) {
      setFormError(apiErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-control bg-brand text-brand-ink">
            <HardHat aria-hidden="true" className="size-6" />
          </span>
          <span className="text-xl font-semibold tracking-tight text-ink">SiteOps</span>
        </div>
        <Card>
          <CardBody className="p-6">
            {!token ? (
              <Alert title="This link is incomplete">
                Open the full link you were sent, or ask your administrator for a new one.
              </Alert>
            ) : done ? (
              <div className="text-center">
                <CircleCheck aria-hidden="true" className="mx-auto size-10 text-success" />
                <h1 className="mt-3 text-lg font-semibold text-ink">Your password is set</h1>
                <p className="mt-1 text-sm text-ink-muted">You can now sign in with your email.</p>
                <Link
                  to="/login"
                  className="mt-5 inline-flex min-h-10 items-center rounded-control bg-brand px-4 text-sm font-semibold text-brand-ink"
                >
                  Go to sign in
                </Link>
              </div>
            ) : (
              <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
                <div>
                  <h1 className="text-lg font-semibold text-ink">Choose your password</h1>
                  <p className="mt-1 text-sm text-ink-muted">
                    You will use it with your email to sign in.
                  </p>
                </div>
                {formError && <Alert>{formError}</Alert>}
                <PasswordField
                  label="New password"
                  value={password}
                  onChange={setPassword}
                  error={errors.password}
                  required
                />
                <PasswordField
                  label="Repeat the password"
                  value={confirm}
                  onChange={setConfirm}
                  error={errors.confirm}
                  showRules={false}
                  required
                />
                <Button type="submit" fullWidth loading={submitting}>
                  Set password
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
