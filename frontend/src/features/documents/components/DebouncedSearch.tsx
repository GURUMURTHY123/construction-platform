import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui';

interface DebouncedSearchProps {
  /** The committed value, normally read from the URL. */
  value: string;
  /** Called once typing has paused for `delayMs`. */
  onCommit: (value: string) => void;
  placeholder?: string;
  delayMs?: number;
}

/**
 * A search box that feels instant but only reports a change after a pause, so the list is not
 * re-requested on every keystroke. The committed value stays the source of truth: when it changes
 * from outside (back button, "clear filters"), the box follows it.
 */
export function DebouncedSearch({
  value,
  onCommit,
  placeholder,
  delayMs = 300,
}: DebouncedSearchProps) {
  const [text, setText] = useState(value);

  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onCommit(text), delayMs);
    return () => clearTimeout(timer);
    // `value` and `onCommit` are left out on purpose: only typing should restart the timer.
  }, [text, delayMs]);

  return (
    <Input
      type="search"
      placeholder={placeholder}
      value={text}
      onChange={(event) => setText(event.target.value)}
      leading={<Search className="size-4" />}
    />
  );
}
