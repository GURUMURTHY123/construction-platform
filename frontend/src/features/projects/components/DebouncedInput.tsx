import { useEffect, useState } from 'react';
import { Input, type InputProps } from '@/components/ui/Input';
import { useDebouncedValue } from '../use-debounced-value';

interface DebouncedInputProps extends Omit<InputProps, 'value' | 'onChange'> {
  /** The committed value, normally read from the URL. */
  value: string;
  /** Called once typing has paused for `delayMs`. */
  onCommit: (value: string) => void;
  delayMs?: number;
}

/**
 * A text box that feels instant but only reports a change after a pause. The URL stays the source
 * of truth: when it changes from outside (back button, "clear filters"), the box follows it.
 */
export function DebouncedInput({ value, onCommit, delayMs = 300, ...rest }: DebouncedInputProps) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text, delayMs);

  // Follow outside changes to the committed value.
  useEffect(() => setText(value), [value]);

  // Report the typed value after the pause, unless it already matches what is committed.
  useEffect(() => {
    if (debounced !== value) onCommit(debounced);
    // Only a new debounced value should trigger a commit; `value` changing is handled above.
  }, [debounced]);

  return <Input {...rest} value={text} onChange={(event) => setText(event.target.value)} />;
}
