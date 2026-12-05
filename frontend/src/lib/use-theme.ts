import { useCallback, useEffect, useState } from 'react';
import {
  applyTheme,
  getSystemTheme,
  readStoredTheme,
  resolveInitialTheme,
  storeTheme,
  type Theme,
} from './theme';

/** Current theme plus a toggle. The choice is saved; without one we follow the system setting. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(resolveInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Until the user picks a theme themselves, track changes to the system preference.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (!readStoredTheme()) setTheme(getSystemTheme());
    };
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    setTheme(next);
  }, [theme]);

  return { theme, toggleTheme };
}
