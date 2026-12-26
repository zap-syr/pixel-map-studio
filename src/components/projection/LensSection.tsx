import { lengthCodec } from '../../lib/fieldCodecs';
import { SURFACE_LIMITS, getSurfaceMetrics, getThrowDistance, throwRatioFor } from '../../lib/projection';
import { useUnits } from '../../store/appSettingsStore';
import { getSelectedProjector } from '../../lib/projectorKeys';
import { describeImageSize } from '../../lib/projectorText';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import type { SurfaceConfig } from '../../types/surface';
import NumberField from '../NumberField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import TopViewFigure from './TopViewFigure';
import { useRevertibleEdit } from './useRevertibleEdit';

const BODY_ID = 'projector-lens-body';

/** Throw ratio and distance to the wall, each calculated from the other, over the top view. */
export default function LensSection() {
  const { activeSurface: s, updateSurface } = useSurfaces();
  const { chosen, collapsed, toggleSection } = useProjectorsUi();
  const update = (patch: Partial<SurfaceConfig>) => updateSurface(s.id, patch);
  const edit = useRevertibleEdit(s, update);
  const metrics = getSurfaceMetrics(s);
  const units = useUnits();
  const whole = metrics.simple;
  const { min, max } = SURFACE_LIMITS.throwRatio;

  return (
    <section aria-label="Lens and distance" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Lens and distance"
        note={metrics.count > 1 ? `same for all ${metrics.count}` : undefined}
        collapse={{ collapsed: collapsed.lens, onToggle: () => toggleSection('lens'), bodyId: BODY_ID }}
      />
      {!collapsed.lens && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <dl className="flex items-baseline justify-between gap-2 whitespace-nowrap">
            <dt className="text-caption font-medium text-fg-muted">Image per projector</dt>
            <dd className="tabular">{describeImageSize(metrics, units)}</dd>
          </dl>
          <div className="grid grid-cols-2 gap-x-2">
            <NumberField
              label="Throw ratio"
              hint="Distance to the wall divided by the image width. The lens data sheet lists it."
              suffix=": 1"
              integer={false}
              digits={2}
              step={0.1}
              min={min}
              max={max}
              disabled={whole}
              blank={whole}
              value={s.throwRatio}
              onChange={(throwRatio) => update({ throwRatio })}
            />
            <NumberField
              label="Distance to the wall"
              hint="Measured from the lens. Type it to get the throw ratio you need."
              codec={lengthCodec(units, 2, 0.1)}
              integer={false}
              // The distances of the shortest and the longest lens, at the precision of the field
              min={Math.ceil(min * metrics.outputWidthM * 100) / 100}
              max={Math.floor(max * metrics.outputWidthM * 100) / 100}
              disabled={whole}
              blank={whole}
              value={getThrowDistance(s, metrics)}
              {...edit.field}
              onChange={(distance) => edit.change({ throwRatio: throwRatioFor(distance, metrics) })}
            />
          </div>
          <TopViewFigure surface={s} metrics={metrics} selected={getSelectedProjector(s, chosen)} />
        </div>
      )}
    </section>
  );
}
