import { THEMES, THEME_KEYS } from '../lib/themes';
import type { ColorTheme } from '../types/pattern';
import ThemeSwatch from './ThemeSwatch';
import type { SelectOption } from './ui/Select';

/** Theme list with a color swatch before each name (names stay visible for color-blind users). */
export const THEME_OPTIONS: ReadonlyArray<SelectOption<ColorTheme>> = THEME_KEYS.map((key) => ({
  value: key,
  label: THEMES[key].label,
  leading: <ThemeSwatch theme={key} />,
}));
