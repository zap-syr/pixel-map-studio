import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  formatPitchResolution,
  getPanelSizePatch,
  getPanelSizeValue,
  getPitchValue,
  getResolutionHint,
} from '../lib/presetSelection';
import {
  CUSTOM_PRESET,
  PANEL_SIZE_PRESETS,
  PITCH_PRESETS,
  applyPitchPreset,
  type Custom,
  type PanelSizeKey,
  type PitchKey,
} from '../lib/presets';
import { MAX_GRID, MAX_PANEL_MM, MAX_PANEL_RES } from '../lib/projectFile';
import type { ColorTheme, PatternConfig } from '../types/pattern';
import NumberField from './NumberField';
import { THEME_OPTIONS } from './themeOptions';
import Select, { type SelectOption } from './ui/Select';
import { labelClass } from './ui/styles';

const CUSTOM_OPTION: SelectOption<Custom> = { value: CUSTOM_PRESET, label: 'Custom' };

const PANEL_SIZE_OPTIONS: ReadonlyArray<SelectOption<PanelSizeKey | Custom>> = [
  ...PANEL_SIZE_PRESETS.map((p) => ({ value: p.key, label: p.label })),
  CUSTOM_OPTION,
];

export type PanelValues = Pick<
  PatternConfig,
  'physicalWidthMm' | 'physicalHeightMm' | 'panelResX' | 'panelResY' | 'cols' | 'rows' | 'colorTheme'
>;

interface PanelFieldsProps {
  value: PanelValues;
  onChange: (patch: Partial<PanelValues>) => void;
  /** For Columns and Rows, when a change there has to carry more than the number. */
  onGridChange?: (patch: { cols?: number; rows?: number }) => void;
  /** Around one edit of Columns or Rows. */
  gridEdit?: { onFocus: () => void; onBlur: () => void };
}

/**
 * The panel of a screen, its grid and its color: the fields of the screen settings and of "New screens" in the
 * settings of the app. The parent gives the gap between them; re-mount for another screen.
 */
export default function PanelFields({ value: p, onChange, onGridChange = onChange, gridEdit }: PanelFieldsProps) {
  const sizeId = useId();
  const pitchId = useId();
  const themeId = useId();
  const resolutionLabelId = useId();
  const customSizeRef = useRef<HTMLDivElement | null>(null);

  // "Custom" can be chosen while the numbers still match a preset; on a re-mount the numbers decide again
  const [forceCustomSize, setForceCustomSize] = useState(false);
  const [forceCustomPitch, setForceCustomPitch] = useState(false);

  const sizeValue = getPanelSizeValue(p, forceCustomSize);
  const pitchValue = getPitchValue(p, forceCustomPitch);

  // The pitch options show the resolution they give at the current panel size
  const pitchOptions = useMemo<ReadonlyArray<SelectOption<PitchKey | Custom>>>(
    () => [
      ...PITCH_PRESETS.map((preset) => ({
        value: preset.key,
        label: preset.label,
        secondary: formatPitchResolution(preset, { physicalWidthMm: p.physicalWidthMm, physicalHeightMm: p.physicalHeightMm }),
      })),
      CUSTOM_OPTION,
    ],
    [p.physicalWidthMm, p.physicalHeightMm],
  );

  // After choosing Custom the freshly shown width field takes the focus
  useEffect(() => {
    if (forceCustomSize) customSizeRef.current?.querySelector('input')?.focus();
  }, [forceCustomSize]);

  const chooseSize = (value: PanelSizeKey | Custom) => {
    setForceCustomSize(value === CUSTOM_PRESET);
    if (value !== CUSTOM_PRESET) onChange(getPanelSizePatch(p, value, forceCustomPitch));
  };

  const choosePitch = (value: PitchKey | Custom) => {
    setForceCustomPitch(value === CUSTOM_PRESET);
    if (value !== CUSTOM_PRESET) onChange(applyPitchPreset(p, value));
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-x-2 gap-y-field">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={sizeId} className={labelClass}>
            Panel size
          </label>
          <Select<PanelSizeKey | Custom> id={sizeId} value={sizeValue} options={PANEL_SIZE_OPTIONS} onChange={chooseSize} />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={pitchId} className={labelClass}>
            Pixel pitch
          </label>
          <Select<PitchKey | Custom> id={pitchId} value={pitchValue} options={pitchOptions} onChange={choosePitch} />
        </div>
      </div>

      {sizeValue === CUSTOM_PRESET && (
        <div ref={customSizeRef} className="grid grid-cols-2 gap-x-2">
          <NumberField
            label="Panel width"
            suffix="mm"
            integer={false}
            max={MAX_PANEL_MM}
            value={p.physicalWidthMm}
            onChange={(physicalWidthMm) => onChange({ physicalWidthMm })}
          />
          <NumberField
            label="Panel height"
            suffix="mm"
            integer={false}
            max={MAX_PANEL_MM}
            value={p.physicalHeightMm}
            onChange={(physicalHeightMm) => onChange({ physicalHeightMm })}
          />
        </div>
      )}

      <div role="group" aria-labelledby={resolutionLabelId} className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span id={resolutionLabelId} className={labelClass}>
            Panel resolution
          </span>
          <span className="rounded-full bg-raised px-2 text-caption text-fg-muted tabular">
            {getResolutionHint(pitchValue, forceCustomPitch)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-2">
          <NumberField
            labelHidden
            label="Panel resolution width"
            suffix="px"
            max={MAX_PANEL_RES}
            value={p.panelResX}
            onChange={(panelResX) => onChange({ panelResX })}
          />
          <NumberField
            labelHidden
            label="Panel resolution height"
            suffix="px"
            max={MAX_PANEL_RES}
            value={p.panelResY}
            onChange={(panelResY) => onChange({ panelResY })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-2">
        <NumberField {...gridEdit} label="Columns" suffix="panels" max={MAX_GRID} value={p.cols} onChange={(cols) => onGridChange({ cols })} />
        <NumberField {...gridEdit} label="Rows" suffix="panels" max={MAX_GRID} value={p.rows} onChange={(rows) => onGridChange({ rows })} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={themeId} className={labelClass}>
          Color theme
        </label>
        <Select<ColorTheme> id={themeId} value={p.colorTheme} options={THEME_OPTIONS} onChange={(colorTheme) => onChange({ colorTheme })} />
      </div>
    </>
  );
}
