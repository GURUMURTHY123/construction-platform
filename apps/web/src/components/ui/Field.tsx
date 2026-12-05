import { createContext, useContext, useId, type LabelHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

interface ControlProps {
  id?: string;
  invalid?: boolean;
  'aria-describedby'?: string;
}

/**
 * Lets Input, Textarea, Select and Checkbox pick up the id, aria-invalid and aria-describedby
 * from a surrounding <Field>, while still working on their own.
 */
export function useFieldControl(props: ControlProps) {
  const field = useContext(FieldContext);
  const describedBy =
    [props['aria-describedby'], field?.describedBy].filter(Boolean).join(' ') || undefined;
  const invalid = props.invalid ?? field?.invalid ?? false;
  return {
    id: props.id ?? field?.id,
    invalid,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
  };
}

export function Label({ className, children, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn('text-sm font-medium text-ink', className)} {...rest}>
      {children}
    </label>
  );
}

interface FieldProps {
  label: string;
  /** Short helper text under the control. */
  hint?: string;
  /** Validation message. Replaces the hint and marks the control invalid. */
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const id = useId();
  const messageId = error || hint ? `${id}-message` : undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy: messageId, invalid: Boolean(error) }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <Label htmlFor={id}>
          {label}
          {required && (
            <span aria-hidden="true" className="ml-0.5 text-danger-ink">
              *
            </span>
          )}
        </Label>
        {children}
        {error ? (
          <p id={messageId} role="alert" className="text-sm text-danger-ink">
            {error}
          </p>
        ) : hint ? (
          <p id={messageId} className="text-sm text-ink-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
