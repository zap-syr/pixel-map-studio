import { useId } from 'react';
import { THEMES, THEME_KEYS } from '../lib/themes';
import { usePatterns } from '../store/usePatterns';
import type { ColorTheme } from '../types/pattern';
import NumberField from './NumberField';
import TextField from './TextField';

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

      <div className="flex flex-col gap-1">
        <label htmlFor={themeId} className="text-xs text-gray-400">
          Color theme
        </label>
        <select
          id={themeId}
          value={p.colorTheme}
          onChange={(e) => updatePattern(p.id, { colorTheme: e.target.value as ColorTheme })}
          className="w-full rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm text-gray-100 outline-none focus:ring-2 focus:ring-sky-500"
        >
          {THEME_KEYS.map((key) => (
            <option key={key} value={key}>
              {THEMES[key].label}
            </option>
          ))}
        </select>
      </div>

      {p.removedPanels.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-md border border-gray-800 bg-gray-900 p-2">
          <p className="text-xs text-gray-400">
            {p.removedPanels.length} panel(s) removed. They are transparent in the exported PNG.
          </p>
          <button
            type="button"
            onClick={() => updatePattern(p.id, { removedPanels: [] })}
            className="rounded-md border border-gray-700 px-2 py-1.5 text-sm text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            Restore all panels
          </button>
        </div>
      )}
    </section>
  );
}
