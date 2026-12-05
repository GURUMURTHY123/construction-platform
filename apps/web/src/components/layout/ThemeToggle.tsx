import { Moon, Sun } from 'lucide-react';
import { IconButton } from '@/components/ui';
import { useTheme } from '@/lib/use-theme';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <IconButton
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      icon={theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
      onClick={toggleTheme}
    />
  );
}
