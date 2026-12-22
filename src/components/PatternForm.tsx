import { useId } from 'react';
import { THEMES, THEME_KEYS } from '../lib/themes';
import { usePatterns } from '../store/usePatterns';
import type { ColorTheme } from '../types/pattern';
import NumberField from './NumberField';
import TextField from './TextField';
import Button from './ui/Button';
import Select, { type SelectOption } from './ui/Select';
import { labelClass } from './ui/styles';

/** Theme list with a color swatch before each name (names stay visible for color-blind users). */
const THEME_OPTIONS: ReadonlyArray<SelectOption<ColorTheme>> = THEME_KEYS.map((key) => ({
  value: key,
  label: THEMES[key].label,
  leading: (
    <span
      aria-hidden
      className="size-3 shrink-0 rounded-chip ring-1 ring-white/20 ring-inset"
      style={{ backgroundColor: THEMES[key].main }}
    />
  ),
}));

export default function PatternForm() {
  const { activePattern: p, updatePattern } = usePatterns();
  const themeId = useId();

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Settings</h2>

      <TextField label="Screen name" value={p.screenName} onChange={(screenName) => updatePattern(p.id, { screenName })} />

      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Panels W (cols)" value={p.cols} onChange={(cols) => updatePattern(p.id, { cols })} />
        <NumberField label="Panels H (rows)" value={p.rows} onChange={(rows) => updatePattern(p.id, { rows })} />
        <NumberField
          label="Panel resolution W"
          suffix="px"
          value={p.panelResX}
          onChange={(panelResX) => updatePattern(p.id, { panelResX })}
        />
        <NumberField
          label="Panel resolution H"
          suffix="px"
          value={p.panelResY}
          onChange={(panelResY) => updatePattern(p.id, { panelResY })}
        />
        <NumberField
          label="Panel size W"
          suffix="mm"
          integer={false}
          value={p.physicalWidthMm}
          onChange={(physicalWidthMm) => updatePattern(p.id, { physicalWidthMm })}
        />
        <NumberField
          label="Panel size H"
          suffix="mm"
          integer={false}
          value={p.physicalHeightMm}
          onChange={(physicalHeightMm) => updatePattern(p.id, { physicalHeightMm })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={themeId} className={labelClass}>
          Color theme
        </label>
        <Select<ColorTheme>
          id={themeId}
          value={p.colorTheme}
          options={THEME_OPTIONS}
          onChange={(colorTheme) => updatePattern(p.id, { colorTheme })}
        />
      </div>

      {p.removedPanels.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md border border-gray-800 bg-gray-900 p-2">
          <p className="text-xs text-gray-400">
            {p.removedPanels.length} panel(s) removed. They are transparent in the exported PNG.
          </p>
          <Button onClick={() => updatePattern(p.id, { removedPanels: [] })}>Restore all panels</Button>
        </div>
      )}
    </section>
  );
}
