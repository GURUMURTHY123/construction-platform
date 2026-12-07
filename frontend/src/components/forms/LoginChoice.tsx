import { PasswordField } from './PasswordField';

export type LoginMode = 'link' | 'password';

interface LoginChoiceProps {
  mode: LoginMode;
  onModeChange: (mode: LoginMode) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  passwordError?: string;
}

/**
 * How a new login gets its password: the person sets it themselves through a one-time link (the
 * default, so an admin never makes up a password and passes it on), or the admin sets one now.
 */
export function LoginChoice({
  mode,
  onModeChange,
  password,
  onPasswordChange,
  passwordError,
}: LoginChoiceProps) {
  const option = (value: LoginMode, label: string, hint: string) => (
    <label className="flex cursor-pointer gap-2.5 rounded-control border p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft/40">
      <input
        type="radio"
        name="login-mode"
        value={value}
        checked={mode === value}
        onChange={() => onModeChange(value)}
        className="mt-0.5 accent-brand"
      />
      <span>
        <span className="font-medium text-ink">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
    </label>
  );

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium text-ink">Password</legend>
      {option(
        'link',
        'They set it themselves',
        'You get a one-time link to share; it works once and expires in 7 days.',
      )}
      {option('password', 'Set a password now', 'You tell them the password yourself.')}
      {mode === 'password' && (
        <PasswordField
          label="New password"
          value={password}
          onChange={onPasswordChange}
          error={passwordError}
          required
        />
      )}
    </fieldset>
  );
}
