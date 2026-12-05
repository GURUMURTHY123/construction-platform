import { useState } from 'react';
import { Check, Circle, Eye, EyeOff } from 'lucide-react';
import { passwordSchema } from '@site/shared';
import { Field, IconButton, Input } from '@/components/ui';
import { cn } from '@/lib/cn';

// Each rule is matched against the message the shared passwordSchema reports, so the checklist
// can never drift from what the API enforces.
const RULES = [
  { label: '8 or more characters', failure: 'At least 8 characters' },
  { label: 'A letter', failure: 'Must contain a letter' },
  { label: 'A number', failure: 'Must contain a number' },
] as const;

interface PasswordFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  hint?: string;
  /** Show the live rules checklist under the field (on for choosing a new password). */
  showRules?: boolean;
}

export function PasswordField({
  label = 'Password',
  value,
  onChange,
  error,
  required,
  hint,
  showRules = true,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const result = passwordSchema.safeParse(value);
  const failures = new Set(result.success ? [] : result.error.issues.map((issue) => issue.message));

  return (
    <Field label={label} error={error} hint={hint} required={required}>
      <Input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="new-password"
        trailing={
          <IconButton
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            icon={visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            onClick={() => setVisible((current) => !current)}
          />
        }
      />
      {showRules && (
        <ul aria-label="Rules for a good password" className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {RULES.map((rule) => {
            const met = value.length > 0 && !failures.has(rule.failure);
            return (
              <li
                key={rule.label}
                className={cn(
                  'flex items-center gap-1.5 text-xs',
                  met ? 'text-success-ink' : 'text-ink-muted',
                )}
              >
                {met ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : (
                  <Circle aria-hidden="true" className="size-3.5" />
                )}
                {rule.label}
                <span className="sr-only">{met ? ' (met)' : ' (not met yet)'}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Field>
  );
}
