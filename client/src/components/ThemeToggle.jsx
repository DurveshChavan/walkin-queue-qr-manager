import { Moon, Sun } from 'lucide-react';

export default function ThemeToggle({ theme, onToggle }) {
  return (
    <button
      type="button"
      className="theme-icon-btn"
      onClick={onToggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      data-ring
    >
      <span className="theme-glyph glyph-moon" aria-hidden="true">
        <Moon size={18} strokeWidth={2} />
      </span>
      <span className="theme-glyph glyph-sun" aria-hidden="true">
        <Sun size={18} strokeWidth={2} />
      </span>
    </button>
  );
}
