import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useDebouncedValue } from '@/lib/hooks';
import { Input, type InputProps } from './Input';

export interface SearchInputProps extends Omit<InputProps, 'value' | 'onChange'> {
  /** The committed value, normally read from the URL. */
  value: string;
  /** Called with the trimmed text once typing has paused for `delayMs`. */
  onCommit: (value: string) => void;
  delayMs?: number;
}

/**
 * A text box that feels instant but only reports a change after a pause, so a list is not requested on
 * every keystroke. The committed value stays the source of truth: when it changes from outside (the
 * back button, "Clear filters"), the box follows it.
 */
export function SearchInput({
  value,
  onCommit,
  delayMs = 300,
  type = 'search',
  leading = <Search className="size-4" aria-hidden="true" />,
  ...rest
}: SearchInputProps) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text.trim(), delayMs);

  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (debounced !== value) onCommit(debounced);
    // Only a new debounced value should commit; `value` and `onCommit` changing must not re-commit.
  }, [debounced]);

  return (
    <Input
      {...rest}
      type={type}
      leading={leading}
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}
