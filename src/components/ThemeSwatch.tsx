import { THEMES } from '../lib/themes';
import type { ColorTheme } from '../types/pattern';

/** 12 px color chip of a theme (list rows, the Settings title, the theme select). Decorative: the name is always next to it. */
export default function ThemeSwatch({ theme, className = '' }: { theme: ColorTheme; className?: string }) {
  return (
    <span
      aria-hidden
      className={`size-3 shrink-0 rounded-chip ring-1 ring-white/20 ring-inset ${className}`}
      style={{ backgroundColor: THEMES[theme].main }}
    />
  );
}
