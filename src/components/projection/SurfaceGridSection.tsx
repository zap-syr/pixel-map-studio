import { useId } from 'react';
import { lengthCodec } from '../../lib/fieldCodecs';
import { SURFACE_LIMITS } from '../../lib/projection';
import { colorPatch, getColorChoice, type ColorChoice } from '../../lib/surfaceFields';
import type { Units } from '../../lib/units';
import { useUnits } from '../../store/appSettingsStore';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import NumberField from '../NumberField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import ThemeSwatch from '../ThemeSwatch';
import { THEME_OPTIONS } from '../themeOptions';
import Select, { type SelectOption } from '../ui/Select';
import { labelClass } from '../ui/styles';
import OriginPicker from './OriginPicker';
import SurfaceSwitches, { type SurfaceSwitch } from './SurfaceSwitches';
import { useSurfaceTargets } from './useSurfaceTargets';

const getGridSwitches = (units: Units): ReadonlyArray<SurfaceSwitch> => [
  { key: 'showCheckerboard', label: 'Checkerboard' },
  {
    key: 'showMeterScale',
    label: 'Edge scale',
    hint: `Ticks and numbers in ${units === 'metric' ? 'meters' : 'feet'} along the edges, counted from the origin.`,
  },
  { key: 'showVerticalLines', label: 'Vertical lines' },
  { key: 'showCenterCross', label: 'Center cross', hint: 'Marks the exact middle of the surface, whatever the origin is.' },
  { key: 'showHorizontalLines', label: 'Horizontal lines' },
];

const PROJECTOR_OPTIONS: ReadonlyArray<SelectOption<ColorChoice>> = [
  { value: 'projector', label: 'Per projector', leading: <ThemeSwatch theme="projector" /> },
  ...THEME_OPTIONS,
];

const BODY_ID = 'surface-grid-body';

/** Cell, color and origin of the grid, and what of it is drawn. */
export default function SurfaceGridSection() {
  const { activeSurface: s, updateSurface } = useSurfaces();
  const { collapsed, toggleSection } = useSurfacesUi();
  const { targets, batch, updateTargets } = useSurfaceTargets();
  const colorId = useId();
  const units = useUnits();
  const update = (patch: Partial<SurfaceConfig>) => updateSurface(s.id, patch);

  return (
    <section aria-label="Grid" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Grid"
        // Its switches edit the selection, unlike the cell, color and origin above them
        note={batch ? `${targets.length} selected` : undefined}
        collapse={{ collapsed: collapsed.grid, onToggle: () => toggleSection('grid'), bodyId: BODY_ID }}
      />
      {!collapsed.grid && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <div className="grid grid-cols-2 gap-x-2">
            <div className="flex min-w-0 flex-col gap-field">
              <NumberField
                label="Cell"
                hint="Side of one square, and the distance between the lines."
                codec={lengthCodec(units, 2, 0.1)}
                integer={false}
                min={SURFACE_LIMITS.cellM.min}
                max={SURFACE_LIMITS.cellM.max}
                value={s.cellM}
                onChange={(cellM) => update({ cellM })}
              />
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={colorId} className={labelClass}>
                  Color
                </label>
                <Select<ColorChoice>
                  id={colorId}
                  value={getColorChoice(s)}
                  options={s.mode === 'projectors' ? PROJECTOR_OPTIONS : THEME_OPTIONS}
                  onChange={(choice) => update(colorPatch(s, choice))}
                />
              </div>
            </div>
            <OriginPicker value={s.origin} onChange={(origin) => update({ origin })} />
          </div>
          <SurfaceSwitches targets={targets} switches={getGridSwitches(units)} update={updateTargets} />
        </div>
      )}
    </section>
  );
}
