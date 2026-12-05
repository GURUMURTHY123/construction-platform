import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui';

const DEBOUNCE_MS = 300;

interface SearchBoxProps {
  /** The committed value (for example from the URL). */
  value: string;
  onCommit: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
}

/**
 * A search field that waits for a pause in typing before telling the parent, so every keystroke
 * does not become a request (and, for URL state, a history update).
 */
export function SearchBox({ value, onCommit, label, placeholder, className }: SearchBoxProps) {
  const [text, setText] = useState(value);

  // Follow outside changes, such as the Back button or "Clear filters".
  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onCommit(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // onCommit changes identity on every render of the parent; only the typed text should restart the timer.
  }, [text]);

  return (
    <Input
      type="search"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(event) => setText(event.target.value)}
      leading={<Search className="size-4" aria-hidden="true" />}
      className={className}
    />
  );
}
