import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFieldControl } from './Field';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  invalid?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, invalid, className, ...rest },
  ref,
) {
  const control = useFieldControl({
    id: rest.id,
    invalid,
    'aria-describedby': rest['aria-describedby'],
  });
  return (
    <label
      htmlFor={control.id}
      className={cn(
        'inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-ink',
        className,
      )}
    >
      <input
        ref={ref}
        type="checkbox"
        {...rest}
        id={control.id}
        aria-invalid={control['aria-invalid']}
        aria-describedby={control['aria-describedby']}
        className="size-4 cursor-pointer rounded accent-brand disabled:cursor-not-allowed"
      />
      {label}
    </label>
  );
});
