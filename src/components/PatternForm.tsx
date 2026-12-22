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
import { describeEditedScreen } from '../lib/screenLabels';
import { THEMES, THEME_KEYS } from '../lib/themes';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import type { ColorTheme } from '../types/pattern';
import NumberField from './NumberField';
import SidebarSectionHeader from './SidebarSectionHeader';
import ThemeSwatch from './ThemeSwatch';
import Button from './ui/Button';
import Select, { type SelectOption } from './ui/Select';
import { labelClass } from './ui/styles';
import Tooltip from './ui/Tooltip';

/** Theme list with a color swatch before each name (names stay visible for color-blind users). */
const THEME_OPTIONS: ReadonlyArray<SelectOption<ColorTheme>> = THEME_KEYS.map((key) => ({
  value: key,
  label: THEMES[key].label,
  leading: <ThemeSwatch theme={key} />,
}));

const CUSTOM_OPTION: SelectOption<Custom> = { value: CUSTOM_PRESET, label: 'Custom' };

const PANEL_SIZE_OPTIONS: ReadonlyArray<SelectOption<PanelSizeKey | Custom>> = [
  ...PANEL_SIZE_PRESETS.map((p) => ({ value: p.key, label: p.label })),
  CUSTOM_OPTION,
];

const BODY_ID = 'screen-settings-body';

export default function PatternForm() {
  const { activePattern: p, updatePattern, screenGroups } = usePatterns();
  const { collapsed, toggleSection } = useScreensUi();
  const { selectedIds } = useScreenSelection();
  const selectedCount = selectedIds.length;
  // The edited screen can sit in a collapsed group, out of sight in the list: say where it is
  const hiddenInGroup = screenGroups.find((g) => g.collapsed && g.screenIds.includes(p.id))?.name ?? null;
  const editedNote = describeEditedScreen({ name: p.screenName, selectedCount, hiddenInGroup });
  const sizeId = useId();
  const pitchId = useId();
  const themeId = useId();
  const resolutionLabelId = useId();
  const customSizeRef = useRef<HTMLDivElement | null>(null);

  // Typing or stepping through a smaller grid must not lose removed panels: while Columns or Rows has the focus,
  // every change sends the set from the moment of focus, and the reducer prunes that original set
  const removedAtFocus = useRef<string[] | null>(null);
  const gridEdit = {
    onFocus: () => {
      removedAtFocus.current = p.removedPanels;
    },
    onBlur: () => {
      removedAtFocus.current = null;
    },
  };
  const changeGrid = (patch: { cols?: number; rows?: number }) => {
    const removedPanels = removedAtFocus.current;
    updatePattern(p.id, removedPanels ? { ...patch, removedPanels } : patch);
  };

  // "Custom" can be chosen while the numbers still match a preset; the form is re-mounted per screen, so
  // these choices are forgotten when another screen is selected (the numbers decide again)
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
    if (value !== CUSTOM_PRESET) updatePattern(p.id, getPanelSizePatch(p, value, forceCustomPitch));
  };

  const choosePitch = (value: PitchKey | Custom) => {
    setForceCustomPitch(value === CUSTOM_PRESET);
    if (value !== CUSTOM_PRESET) updatePattern(p.id, applyPitchPreset(p, value));
  };

  const open = !collapsed.settings;

  return (
    <section aria-label="Screen settings" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Settings"
        note={
          <Tooltip content={editedNote.text} side="bottom" className="min-w-0" passThrough>
            <span className={`inline-flex min-w-0 items-center gap-1.5 text-fg ${hiddenInGroup ? 'max-w-64' : selectedCount >= 2 ? 'max-w-56' : 'max-w-40'}`}>
              <ThemeSwatch theme={p.colorTheme} />
              {/* One text run, so the comma sits right after the name (no flex gap before it) */}
              <span className="min-w-0 truncate">
                {editedNote.prefix && <span className="text-fg-muted">{editedNote.prefix}</span>}
                {editedNote.name}
                {editedNote.suffix && <span className="text-fg-muted">{editedNote.suffix}</span>}
              </span>
            </span>
          </Tooltip>
        }
        collapse={{ collapsed: collapsed.settings, onToggle: () => toggleSection('settings'), bodyId: BODY_ID }}
      />

      {open && (
        <div id={BODY_ID} className="flex flex-col gap-field">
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
                onChange={(physicalWidthMm) => updatePattern(p.id, { physicalWidthMm })}
              />
              <NumberField
                label="Panel height"
                suffix="mm"
                integer={false}
                max={MAX_PANEL_MM}
                value={p.physicalHeightMm}
                onChange={(physicalHeightMm) => updatePattern(p.id, { physicalHeightMm })}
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
                onChange={(panelResX) => updatePattern(p.id, { panelResX })}
              />
              <NumberField
                labelHidden
                label="Panel resolution height"
                suffix="px"
                max={MAX_PANEL_RES}
                value={p.panelResY}
                onChange={(panelResY) => updatePattern(p.id, { panelResY })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-2">
            <NumberField {...gridEdit} label="Columns" suffix="panels" max={MAX_GRID} value={p.cols} onChange={(cols) => changeGrid({ cols })} />
            <NumberField {...gridEdit} label="Rows" suffix="panels" max={MAX_GRID} value={p.rows} onChange={(rows) => changeGrid({ rows })} />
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
            <div className="flex items-center justify-between gap-2 rounded-control border border-line bg-field py-1.5 pr-1.5 pl-3">
              <div className="min-w-0">
                <p className="text-body text-fg tabular">
                  {p.removedPanels.length} {p.removedPanels.length === 1 ? 'panel' : 'panels'} removed
                </p>
                <p className="text-caption text-fg-subtle">They are transparent in the exported PNG.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => updatePattern(p.id, { removedPanels: [] })}>
                Restore all
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
