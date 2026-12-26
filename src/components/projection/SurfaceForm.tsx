import { useEffect, useId, useRef } from 'react';
import { useSurfaceSelection } from '../../hooks/useSurfaceSelection';
import { densityCodec, lengthCodec } from '../../lib/fieldCodecs';
import type { Units } from '../../lib/units';
import { useUnits } from '../../store/appSettingsStore';
import {
  PROJECTOR_RESOLUTIONS,
  SURFACE_LIMITS,
  fittedPxPatch,
  getFittedPx,
  getSurfaceMetrics,
  modePatch,
  sizePatch,
  type SurfaceMetrics,
} from '../../lib/projection';
import { describeEditedScreen } from '../../lib/screenLabels';
import {
  getOverlapBase,
  getResolutionChoice,
  manualOverlapPatch,
  type ResolutionChoice,
} from '../../lib/surfaceFields';
import { describeAutoOverlap } from '../../lib/surfaceText';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { ProjectorResolution, SurfaceConfig } from '../../types/surface';
import NumberField from '../NumberField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import SegmentedControl, { type Segment } from '../ui/SegmentedControl';
import Select, { type SelectOption } from '../ui/Select';
import { labelClass } from '../ui/styles';
import Tooltip from '../ui/Tooltip';
import SurfaceChip from './SurfaceChip';
import { useRevertibleEdit } from './useRevertibleEdit';

const DENSITY_LABELS: Record<Units, string> = { metric: 'px/m', imperial: 'px/ft' };

const getChoices = (units: Units): ReadonlyArray<Segment<ResolutionChoice>> => [
  { value: 'width', label: 'Width' },
  { value: 'height', label: 'Height' },
  // The segment has the width of the longer of its two labels, so the units never move the others
  { value: 'density', label: DENSITY_LABELS[units], reserve: DENSITY_LABELS[units === 'metric' ? 'imperial' : 'metric'] },
  { value: 'projectors', label: 'Projectors' },
];

const RESOLUTION_OPTIONS: ReadonlyArray<SelectOption<ProjectorResolution>> = [
  ...(Object.keys(PROJECTOR_RESOLUTIONS) as Array<keyof typeof PROJECTOR_RESOLUTIONS>).map((value) => {
    const { label, width, height } = PROJECTOR_RESOLUTIONS[value];
    return { value, label, secondary: `${width} x ${height} px` };
  }),
  { value: 'custom', label: 'Custom' },
];

const BODY_ID = 'surface-settings-body';

interface SectionProps {
  surface: SurfaceConfig;
  update: (patch: Partial<SurfaceConfig>) => void;
}

/** The overlap in percent and in px, with the state of the automatic calculation. */
function OverlapFields({ surface, metrics, update }: SectionProps & { metrics: SurfaceMetrics }) {
  const labelId = useId();
  const single = metrics.count === 1;
  const base = getOverlapBase(metrics);
  const { max } = SURFACE_LIMITS.overlap;
  const edit = useRevertibleEdit(surface, update);
  const fieldsRef = useRef<HTMLDivElement | null>(null);
  // "Set to auto" goes away with the click: the percent field takes the focus, not the body
  const focusPercent = useRef(false);
  useEffect(() => {
    if (!focusPercent.current) return;
    focusPercent.current = false;
    fieldsRef.current?.querySelector('input')?.focus();
  }, [surface.autoOverlap]);
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span id={labelId} className={labelClass}>
          Overlap
        </span>
        {surface.autoOverlap || single ? (
          <span className="rounded-full bg-raised px-2 text-caption text-fg-muted">
            {describeAutoOverlap(metrics.autoFit)}
          </span>
        ) : (
          <Tooltip content="Calculate the overlap from the surface again" passThrough>
            <button
              type="button"
              onClick={() => {
                focusPercent.current = true;
                update({ autoOverlap: true });
              }}
              // The pill keeps the height of the automatic one; the hit area is larger
              className="relative cursor-pointer rounded-full bg-raised px-2 text-caption text-fg-muted after:absolute after:-inset-y-1 after:inset-x-0 hover:bg-segment-thumb"
            >
              {/* The space is part of the name a screen reader says */}
              Manual{' '}
              <span className="ml-0.5 font-medium text-accent">Set to auto</span>
            </button>
          </Tooltip>
        )}
      </div>
      <div ref={fieldsRef} className="grid grid-cols-2 gap-x-2">
        <NumberField
          labelHidden
          label="Overlap, percent"
          suffix="%"
          min={0}
          max={max * 100}
          integer={false}
          digits={1}
          disabled={single}
          value={metrics.overlap * 100}
          {...edit.field}
          // Typing the automatic value is how it is taken over as a manual one
          retypeWrites
          onChange={(percent) => edit.change(manualOverlapPatch(percent / 100))}
        />
        <NumberField
          labelHidden
          label="Overlap, pixels"
          suffix="px"
          min={0}
          max={Math.floor(base * max)}
          disabled={single}
          value={Math.round(metrics.overlap * base)}
          {...edit.field}
          retypeWrites
          onChange={(px) => edit.change(manualOverlapPatch(px / base))}
        />
      </div>
    </div>
  );
}

function ProjectorFields({ surface: s, metrics, update }: SectionProps & { metrics: SurfaceMetrics }) {
  const resolutionId = useId();
  const customRef = useRef<HTMLDivElement | null>(null);
  // Set when "Custom" was just chosen: the freshly shown width field takes the focus
  const focusCustom = useRef(false);
  useEffect(() => {
    if (!focusCustom.current) return;
    focusCustom.current = false;
    customRef.current?.querySelector('input')?.focus();
  }, [s.projectorRes]);

  return (
    <>
      <div className="grid grid-cols-2 gap-x-2">
        <NumberField
          label="Projectors across"
          max={SURFACE_LIMITS.across.max}
          value={s.across}
          onChange={(across) => update({ across })}
        />
        <NumberField
          label="Projectors down"
          max={SURFACE_LIMITS.down.max}
          value={s.down}
          onChange={(down) => update({ down })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={resolutionId} className={labelClass}>
          Projector resolution
        </label>
        <Select<ProjectorResolution>
          id={resolutionId}
          value={s.projectorRes}
          options={RESOLUTION_OPTIONS}
          onChange={(projectorRes) => {
            focusCustom.current = projectorRes === 'custom';
            update({ projectorRes });
          }}
        />
      </div>
      {s.projectorRes === 'custom' && (
        <div ref={customRef} className="grid grid-cols-2 gap-x-2">
          <NumberField
            label="Custom width"
            suffix="px"
            min={SURFACE_LIMITS.customPx.min}
            max={SURFACE_LIMITS.customPx.max}
            value={s.customW}
            onChange={(customW) => update({ customW })}
          />
          <NumberField
            label="Custom height"
            suffix="px"
            min={SURFACE_LIMITS.customPx.min}
            max={SURFACE_LIMITS.customPx.max}
            value={s.customH}
            onChange={(customH) => update({ customH })}
          />
        </div>
      )}
      <OverlapFields surface={s} metrics={metrics} update={update} />
    </>
  );
}

/** Size of the surface and how its resolution is fitted. */
export default function SurfaceForm() {
  const { activeSurface: s, updateSurface } = useSurfaces();
  const { selectedIds } = useSurfaceSelection();
  const { collapsed, toggleSection } = useSurfacesUi();
  const fitLabelId = useId();
  const units = useUnits();
  const metrics = getSurfaceMetrics(s);
  const update = (patch: Partial<SurfaceConfig>) => updateSurface(s.id, patch);
  const edit = useRevertibleEdit(s, update);
  const choice = getResolutionChoice(s);
  const open = !collapsed.settings;
  const selectedCount = selectedIds.length;
  const note = describeEditedScreen({ name: s.name, selectedCount });

  const sideField = (side: 'width' | 'height') => (
    <NumberField
      label={`Image ${side}`}
      hint={`Stays when the size in ${units === 'metric' ? 'meters' : 'feet'} changes; the ${side === 'width' ? 'height' : 'width'} follows.`}
      suffix="px"
      max={SURFACE_LIMITS.sidePx.max}
      value={getFittedPx(s, side)}
      {...edit.field}
      onChange={(px) => edit.change(fittedPxPatch(s, side, px))}
    />
  );

  const sizeField = (label: string, key: 'widthM' | 'heightM') => (
    <NumberField
      label={label}
      codec={lengthCodec(units, 2, 0.1)}
      integer={false}
      min={SURFACE_LIMITS.sizeM.min}
      max={SURFACE_LIMITS.sizeM.max}
      value={s[key]}
      {...edit.field}
      onChange={(value) => edit.change(sizePatch(s, { [key]: value }))}
    />
  );

  return (
    <section aria-label="Surface settings" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Settings"
        note={
          <SurfaceChip surface={s} title={note.text} wide={selectedCount >= 2}>
            {note.prefix && <span className="text-fg-muted">{note.prefix}</span>}
            {note.name}
            {note.suffix && <span className="text-fg-muted">{note.suffix}</span>}
          </SurfaceChip>
        }
        collapse={{ collapsed: collapsed.settings, onToggle: () => toggleSection('settings'), bodyId: BODY_ID }}
      />

      {open && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <div className="grid grid-cols-2 gap-x-2">
            {sizeField('Surface width', 'widthM')}
            {sizeField('Surface height', 'heightM')}
          </div>

          <div className="flex flex-col gap-1.5">
            <span id={fitLabelId} className={labelClass}>
              Fit resolution to
            </span>
            <SegmentedControl
              size="sm"
              natural
              aria-labelledby={fitLabelId}
              value={choice}
              options={getChoices(units)}
              onChange={(next) => update(modePatch(s, next))}
            />
          </div>

          {choice === 'width' && sideField('width')}
          {choice === 'height' && sideField('height')}
          {choice === 'density' && (
            <NumberField
              label={units === 'metric' ? 'Pixels per meter' : 'Pixels per foot'}
              codec={densityCodec(units)}
              integer={false}
              min={SURFACE_LIMITS.pxPerM.min}
              max={SURFACE_LIMITS.pxPerM.max}
              value={s.pxPerM}
              onChange={(pxPerM) => update({ pxPerM })}
            />
          )}
          {choice === 'projectors' && <ProjectorFields surface={s} metrics={metrics} update={update} />}
        </div>
      )}
    </section>
  );
}
