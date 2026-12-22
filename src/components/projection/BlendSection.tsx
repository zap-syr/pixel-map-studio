import { useId } from 'react';
import { SURFACE_LIMITS, getSurfaceMetrics } from '../../lib/projection';
import { getSelectedProjector } from '../../lib/projectorKeys';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import type { BlendCurve } from '../../types/surface';
import NumberField from '../NumberField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import SegmentedControl from '../ui/SegmentedControl';
import { labelClass } from '../ui/styles';
import Switch from '../ui/Switch';
import Tooltip from '../ui/Tooltip';
import BlendChart from './BlendChart';
import SurfaceChip from './SurfaceChip';

const CURVES: ReadonlyArray<{ value: BlendCurve; label: string }> = [
  { value: 'linear', label: 'Linear' },
  { value: 'smooth', label: 'Smooth' },
  { value: 'steep', label: 'Steep' },
];

const BODY_ID = 'projector-blend-body';

/** Blend ramps of the active surface; without a seam everything keeps its place and is disabled. */
export default function BlendSection() {
  const { activeSurface: s, updateSurface } = useSurfaces();
  const { chosen, collapsed, toggleSection } = useProjectorsUi();
  const curveLabelId = useId();
  const metrics = getSurfaceMetrics(s);
  const noSeam = metrics.count === 1;
  const off = noSeam || !s.blendRamps;

  return (
    <section aria-label="Blend" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Blend"
        note={
          <SurfaceChip surface={s} title={s.name}>
            {s.name}
          </SurfaceChip>
        }
        collapse={{ collapsed: collapsed.blend, onToggle: () => toggleSection('blend'), bodyId: BODY_ID }}
      />
      {!collapsed.blend && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <Tooltip
            content="Fades each projector out across the overlap, so the shared strip is not twice as bright. Switch off if the media server or the projectors blend."
            passThrough
            className="self-start"
          >
            <Switch
              checked={s.blendRamps && !noSeam}
              disabled={noSeam}
              onChange={(blendRamps) => updateSurface(s.id, { blendRamps })}
              className="min-h-control"
            >
              Blend ramps
            </Switch>
          </Tooltip>
          <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-x-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex">
                <Tooltip content="How quickly the fade runs across the overlap. Smooth suits most setups." passThrough>
                  <span id={curveLabelId} className={labelClass}>
                    Curve
                  </span>
                </Tooltip>
              </div>
              <SegmentedControl<BlendCurve>
                size="sm"
                fullWidth
                aria-labelledby={curveLabelId}
                value={s.blendCurve}
                options={CURVES.map((c) => ({ ...c, disabled: off }))}
                onChange={(blendCurve) => updateSurface(s.id, { blendCurve })}
                className={`h-control ${off ? 'opacity-60' : ''}`}
              />
            </div>
            <NumberField
              label="Gamma"
              hint="Gamma of the projectors, usually 2.2. With a wrong value the overlap looks darker or brighter than the rest."
              integer={false}
              digits={2}
              step={0.1}
              min={SURFACE_LIMITS.gamma.min}
              max={SURFACE_LIMITS.gamma.max}
              disabled={off}
              value={s.gamma}
              onChange={(gamma) => updateSurface(s.id, { gamma })}
            />
          </div>
          <div>
            <BlendChart surface={s} metrics={metrics} selected={getSelectedProjector(s, chosen)} />
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-caption text-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <i aria-hidden className="w-4 border-t-2 border-fg-muted" />
                Light on the wall
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i aria-hidden className="w-4 border-t-2 border-dotted border-fg-muted" />
                Pixel level in the file
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
