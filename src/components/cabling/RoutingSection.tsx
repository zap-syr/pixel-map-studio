import { useState, type ReactNode } from 'react';
import { moveScreenToUnit } from '../../lib/cabling/changes';
import { createRouteSettings } from '../../lib/cabling/defaults';
import { formatRouteSummary, formatScreenMove, getUnitLetter } from '../../lib/cabling/text';
import { MAX_UNITS } from '../../lib/cabling/validate';
import type { RouteSettings } from '../../types/cabling';
import SegmentedControl from '../ui/SegmentedControl';
import Select from '../ui/Select';
import Switch from '../ui/Switch';
import { labelClass } from '../ui/styles';
import AutoRouteButton from './AutoRouteButton';
import CablingSection from './CablingSection';
import { getScreenView } from './getScreenView';
import type { CablingViewProps } from './types';

function Glyph({ width = 16, children }: { width?: number; children: ReactNode }) {
  return (
    <svg width={width} height={16} viewBox={`0 0 ${width} 16`} fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
      {children}
    </svg>
  );
}

/** A screen with a dot in the corner the chains start from. */
function Corner({ x, y }: { x: number; y: number }) {
  return (
    <svg width={13} height={13} viewBox="0 0 13 13" fill="none" stroke="currentColor" aria-hidden>
      <path d="M1.5 1.5h10v10h-10z" />
      <circle cx={x} cy={y} r={2.5} fill="currentColor" stroke="none" />
    </svg>
  );
}

const DIRECTIONS = [
  { value: 'columns' as const, label: '', ariaLabel: 'Columns', tooltip: 'Columns', icon: <Glyph><path d="M4 2v12M8 2v12M12 2v12" /></Glyph> },
  { value: 'rows' as const, label: '', ariaLabel: 'Rows', tooltip: 'Rows', icon: <Glyph><path d="M2 4h12M2 8h12M2 12h12" /></Glyph> },
];
const PATTERNS = [
  { value: 'snake' as const, label: '', ariaLabel: 'Snake', tooltip: 'Snake', icon: <Glyph width={20}><path d="M3 14V2h7v12h7V2" /></Glyph> },
  {
    value: 'same' as const, label: '', ariaLabel: 'Same direction', tooltip: 'Same direction',
    icon: <Glyph width={20}><path d="M4 14V2M10 14V2M16 14V2M2 5l2-3 2 3M8 5l2-3 2 3M14 5l2-3 2 3" /></Glyph>,
  },
];
const CORNERS = (
  [
    ['bottom-left', 'Bottom left', 3, 10],
    ['bottom-right', 'Bottom right', 10, 10],
    ['top-left', 'Top left', 3, 3],
    ['top-right', 'Top right', 10, 3],
  ] as const
).map(([value, name, x, y]) => ({ value, label: '', ariaLabel: name, tooltip: name, icon: <Corner x={x} y={y} /> }));

/** How "Auto route" runs the chains of the screen, and for data the unit it starts on. */
export default function RoutingSection(props: CablingViewProps) {
  const { patterns, cabling, dispatch, ui, onUiChange } = props;
  const { screen, own, edited, data, dataResult } = getScreenView(props);
  const isData = ui.mode === 'data';
  const settings = (isData ? own.data : own.power)?.settings ?? createRouteSettings();
  const change = (patch: Partial<RouteSettings>) =>
    dispatch({ type: 'cabling/routing', mode: ui.mode, id: screen.id, patch });

  const units = data.result.units;
  // A hand-made plan is where its ports are, whatever start unit it has stored, also on several units at once
  const taken = [...new Set(dataResult.chains.flatMap((chain) => (chain.port ? [chain.port.unit] : [])))]
    .sort((a, b) => a - b);
  const first = taken[0] ?? null;
  const onUnit = dataResult.edited ? first : dataResult.startUnit;
  const mixed = dataResult.edited && taken.length > 1;
  // A refusal speaks of the plan and the controller of that moment
  const [refusal, setRefusal] = useState<{ screen: string; at: typeof cabling; text: string } | null>(null);

  const chooseUnit = (value: string) => {
    const grow = value === 'new';
    const unit = grow ? cabling.controller.units + 1 : value === 'auto' ? null : Number(value);
    const tried = grow ? { ...cabling, controller: { ...cabling.controller, units: unit! } } : cabling;
    const move = moveScreenToUnit(patterns, tried, screen.id, unit);
    setRefusal(
      move.problem
        ? { screen: screen.id, at: cabling, text: formatScreenMove({ ...move, problem: move.problem }, unit ?? 1) }
        : null,
    );
    if (move.problem) return;
    if (grow) dispatch({ type: 'cabling/moveToNewUnit', id: screen.id });
    else dispatch({ type: 'cabling/startUnit', id: screen.id, unit });
  };

  const unitOptions = [
    // Where a plan made by hand is now; no choice of its own
    ...(mixed ? [{ value: 'mixed', label: taken.map(getUnitLetter).join(', '), disabled: true }] : []),
    dataResult.edited
      ? { value: 'auto', label: 'Auto', secondary: 'after Auto route', disabled: true }
      : { value: 'auto', label: first && onUnit === null ? `Auto - unit ${getUnitLetter(first)}` : 'Auto' },
    ...units.map(({ unit, freePorts }) => ({
      value: String(unit),
      label: `Unit ${getUnitLetter(unit)}`,
      secondary: freePorts.length === 0 ? 'full' : `${freePorts.length} free`,
      disabled: freePorts.length === 0 && !taken.includes(unit),
    })),
    ...(units.length < MAX_UNITS ? [{ value: 'new', label: `New unit ${getUnitLetter(units.length + 1)}` }] : []),
  ];

  return (
    <CablingSection
      id="routing"
      title="Routing"
      summary={`${formatRouteSummary(settings)}${ui.side === 'rear' ? ' (front)' : ''}`}
      ui={ui}
      onUiChange={onUiChange}
    >
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Direction</span>
          <SegmentedControl
            aria-label="Direction"
            size="sm"
            fullWidth
            value={settings.direction}
            options={DIRECTIONS}
            onChange={(direction) => change({ direction })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Pattern</span>
          <SegmentedControl
            aria-label="Pattern"
            size="sm"
            fullWidth
            value={settings.pattern}
            options={PATTERNS}
            onChange={(pattern) => change({ pattern })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Start corner</span>
          <SegmentedControl
            aria-label="Start corner"
            size="sm"
            value={settings.corner}
            options={CORNERS}
            onChange={(corner) => change({ corner })}
            className="[&_button]:px-1"
          />
        </div>
      </div>

      {isData && units.length > 1 && dataResult.routed && (
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>{screen.screenName} starts on unit</span>
          <Select
            aria-label={`${screen.screenName} starts on unit`}
            value={mixed ? 'mixed' : onUnit === null ? 'auto' : String(onUnit)}
            options={unitOptions}
            onChange={chooseUnit}
          />
          {/* Kept free, so that a refused move shifts nothing */}
          <p role="status" className="min-h-8 text-caption text-warning">
            {refusal?.screen === screen.id && refusal.at === cabling ? refusal.text : ''}
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <Switch checked={settings.keepWhole} onChange={(keepWhole) => change({ keepWhole })}>
          Keep {settings.direction} whole
        </Switch>
        <AutoRouteButton
          screenName={screen.screenName}
          edited={edited}
          onRoute={() => dispatch({ type: 'cabling/autoRoute', mode: ui.mode, id: screen.id })}
        />
      </div>
    </CablingSection>
  );
}
