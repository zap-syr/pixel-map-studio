import { PROJECTOR_COLORS } from '../lib/projection';
import { THEMES } from '../lib/themes';
import type { ColorTheme } from '../types/pattern';

/** The four first projector colors in quarters: every projector has its own color. */
const PER_PROJECTOR_FILL = `conic-gradient(${[1, 2, 3, 0]
  .map((i, quarter) => `${THEMES[PROJECTOR_COLORS[i] ?? 'blue'].main} 0 ${(quarter + 1) * 25}%`)
  .join(', ')})`;

/** 12 px color chip of a theme (list rows, the Settings title, the theme select). Decorative: the name is always next to it. */
export default function ThemeSwatch({ theme, className = '' }: { theme: ColorTheme | 'projector'; className?: string }) {
  return (
    <span
      aria-hidden
      className={`size-3 shrink-0 rounded-chip ring-1 ring-white/20 ring-inset ${className}`}
      style={{ background: theme === 'projector' ? PER_PROJECTOR_FILL : THEMES[theme].main }}
    />
  );
}
