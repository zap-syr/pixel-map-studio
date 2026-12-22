import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import LogoControl from '../LogoControl';
import SidebarSectionHeader from '../SidebarSectionHeader';
import SurfaceSwitches, { type SurfaceSwitch } from './SurfaceSwitches';

const ELEMENT_SWITCHES: ReadonlyArray<SurfaceSwitch> = [
  { key: 'showSurfaceName', label: 'Surface name' },
  { key: 'showSizeInfo', label: 'Size info', hint: 'Size in meters and resolution in pixels, written into the image.' },
  { key: 'showCenterCircle', label: 'Center circle' },
  { key: 'showDiagonals', label: 'Diagonal lines' },
  { key: 'showColorBars', label: 'Color bars' },
  { key: 'showLogo', label: 'Logo' },
];

/** Only mean something with projectors. */
const SPLIT_SWITCHES: ReadonlyArray<SurfaceSwitch> = [
  { key: 'showOverlapZones', label: 'Overlap zones', hint: 'Hatches the parts that two projectors share.' },
  { key: 'showProjectorIds', label: 'Projector IDs' },
];

const BODY_ID = 'surface-elements-body';

/** Switches for what the test pattern of the surface shows, and its logo. */
export default function SurfaceElements() {
  const { activeSurface: s, updateSurface } = useSurfaces();
  const { collapsed, toggleSection } = useSurfacesUi();
  const update = (patch: Partial<SurfaceConfig>) => updateSurface(s.id, patch);
  const split = s.mode === 'projectors';
  const all = split ? [...ELEMENT_SWITCHES, ...SPLIT_SWITCHES] : ELEMENT_SWITCHES;
  const note = collapsed.elements ? `${all.filter(({ key }) => s[key]).length}/${all.length}` : undefined;

  return (
    <section aria-label="Pattern elements" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Pattern elements"
        note={note}
        collapse={{ collapsed: collapsed.elements, onToggle: () => toggleSection('elements'), bodyId: BODY_ID }}
      />
      {!collapsed.elements && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <SurfaceSwitches surface={s} switches={ELEMENT_SWITCHES} update={update} />
          {s.showLogo && (
            // With switches below, the margin keeps the line of an upload error clear of them
            <div className={split ? 'mb-2' : undefined}>
              <LogoControl targets={[s]} onChange={update} />
            </div>
          )}
          {/* Last, so nothing above moves when they come and go with the projectors */}
          {split && <SurfaceSwitches surface={s} switches={SPLIT_SWITCHES} update={update} />}
        </div>
      )}
    </section>
  );
}
