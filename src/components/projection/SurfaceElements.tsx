import { getElementState } from '../../lib/patternElements';
import type { Units } from '../../lib/units';
import { useUnits } from '../../store/appSettingsStore';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import LogoControl from '../LogoControl';
import SidebarSectionHeader from '../SidebarSectionHeader';
import SurfaceSwitches, { type SurfaceSwitch } from './SurfaceSwitches';
import { useSurfaceTargets } from './useSurfaceTargets';

const getElementSwitches = (units: Units): ReadonlyArray<SurfaceSwitch> => [
  { key: 'showSurfaceName', label: 'Surface name' },
  {
    key: 'showSizeInfo',
    label: 'Size info',
    hint: `Size in ${units === 'metric' ? 'meters' : 'feet'} and resolution in pixels, written into the image.`,
  },
  { key: 'showCenterCircle', label: 'Center circle' },
  { key: 'showDiagonals', label: 'Diagonal lines' },
  { key: 'showColorBars', label: 'Color bars' },
  { key: 'showLogo', label: 'Logo' },
];

/** Only mean something with projectors. */
const SPLIT_SWITCHES: ReadonlyArray<SurfaceSwitch> = [
  { key: 'showOverlapZones', label: 'Overlap zones', hint: 'Hatches the parts that two projectors share.' },
  { key: 'showProjectorIds', label: 'Projector names' },
];

const BODY_ID = 'surface-elements-body';

/**
 * Switches for what the test pattern shows, and the logo. With a multi-selection they edit all selected
 * surfaces.
 */
export default function SurfaceElements() {
  const { activeSurface: s } = useSurfaces();
  const { collapsed, toggleSection } = useSurfacesUi();
  const { targets, batch, updateTargets } = useSurfaceTargets();
  // Which switches are shown follows the active surface, like the other settings
  const split = s.mode === 'projectors';
  const elementSwitches = getElementSwitches(useUnits());
  const all = split ? [...elementSwitches, ...SPLIT_SWITCHES] : elementSwitches;
  const note = batch
    ? `${targets.length} selected`
    : collapsed.elements
      ? `${all.filter(({ key }) => s[key]).length}/${all.length}`
      : undefined;

  return (
    <section aria-label="Pattern elements" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Pattern elements"
        note={note}
        collapse={{ collapsed: collapsed.elements, onToggle: () => toggleSection('elements'), bodyId: BODY_ID }}
      />
      {!collapsed.elements && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <SurfaceSwitches targets={targets} switches={elementSwitches} update={updateTargets} />
          {getElementState(targets, 'showLogo') !== 'off' && (
            // With switches below, the margin keeps the line of an upload error clear of them
            <div className={split ? 'mb-2' : undefined}>
              {/* Keyed by the targets so an upload error does not follow the user to other surfaces */}
              <LogoControl key={targets.map((t) => t.id).join(',')} targets={targets} onChange={updateTargets} />
            </div>
          )}
          {/* Last, so nothing above moves when they come and go with the projectors */}
          {split && <SurfaceSwitches targets={targets} switches={SPLIT_SWITCHES} update={updateTargets} />}
        </div>
      )}
    </section>
  );
}
