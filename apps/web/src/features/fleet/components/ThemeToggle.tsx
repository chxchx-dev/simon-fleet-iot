'use client';
import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '../../../lib/theme';

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  return (
    <button type="button" className="ghost icon-btn" aria-label={label} title={label} onClick={() => setTheme(next)}>
      {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}
