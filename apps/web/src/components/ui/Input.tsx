import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFieldControl } from './Field';

export const controlClasses =
  'w-full min-h-10 rounded-control border border-border-strong bg-surface-raised px-3 text-sm text-ink shadow-xs transition-colors ' +
  'hover:border-ink-muted focus-visible:border-focus focus-visible:outline-2 focus-visible:-outline-offset-1 ' +
  'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:opacity-70 aria-[invalid=true]:border-danger';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  /** Icon or control shown inside the left edge. */
  leading?: ReactNode;
  /** Icon or control shown inside the right edge (for example a show/hide button). */
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, leading, trailing, className, ...rest },
  ref,
) {
  const control = useFieldControl({
    id: rest.id,
    invalid,
    'aria-describedby': rest['aria-describedby'],
  });
  const input = (
    <input
      ref={ref}
      {...rest}
      id={control.id}
      aria-invalid={control['aria-invalid']}
      aria-describedby={control['aria-describedby']}
      className={cn(
        controlClasses,
        Boolean(leading) && 'pl-10',
        Boolean(trailing) && 'pr-11',
        className,
      )}
    />
  );
  if (!leading && !trailing) return input;
  return (
    <div className="relative">
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-muted">
          {leading}
        </span>
      )}
      {input}
      {trailing && <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>}
    </div>
  );
});
