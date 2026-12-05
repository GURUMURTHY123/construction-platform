import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui';

interface SearchBoxProps {
  /** The committed value (from the URL). */
  value: string;
  onSearch: (value: string) => void;
  label: string;
  placeholder?: string;
  delayMs?: number;
}

/**
 * A search input that waits for a pause in typing before committing, so each keystroke does not
 * fire a request. The text typed so far lives here; the URL only gets the settled value.
 */
export function SearchBox({ value, onSearch, label, placeholder, delayMs = 300 }: SearchBoxProps) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Follow the URL when it changes from outside (browser back button, "Clear filters").
  useEffect(() => setText(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (next: string) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(next.trim()), delayMs);
  };

  return (
    <Input
      type="search"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(event) => change(event.target.value)}
      leading={<Search aria-hidden="true" className="size-4" />}
    />
  );
}
