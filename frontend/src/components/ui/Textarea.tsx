import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { useFieldControl } from './Field';
import { controlClasses } from './Input';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid, className, rows = 4, ...rest },
  ref,
) {
  const control = useFieldControl({
    id: rest.id,
    invalid,
    'aria-describedby': rest['aria-describedby'],
  });
  return (
    <textarea
      ref={ref}
      rows={rows}
      {...rest}
      id={control.id}
      aria-invalid={control['aria-invalid']}
      aria-describedby={control['aria-describedby']}
      className={cn(controlClasses, 'resize-y py-2 leading-relaxed', className)}
    />
  );
});
