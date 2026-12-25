import { getDevice, getDeviceGroups, getFamilyPortPx } from '../../lib/cabling/controllers';
import { formatControllerSummary, formatInt } from '../../lib/cabling/text';
import { MAX_PORTS, MAX_UNITS } from '../../lib/cabling/validate';
import { formatDecimal } from '../../lib/projectionLayout';
import type { ControllerPatch } from '../../store/cablingReducer';
import type { BitDepth, ControllerFamily } from '../../types/cabling';
import NumberField from '../NumberField';
import SegmentedControl from '../ui/SegmentedControl';
import Select, { type SelectOption } from '../ui/Select';
import Switch from '../ui/Switch';
import { labelClass } from '../ui/styles';
import CablingSection from './CablingSection';
import type { CablingViewProps } from './types';

const FRAME_RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 120, 144];
const BIT_DEPTHS: BitDepth[] = [8, 10, 12];
const COUNTS = [
  { value: 'rectangle', label: 'Rectangle around it' },
  { value: 'panels', label: 'Panels only' },
];
const CUSTOM = 'custom|';

/** The controller of the project: its model and the signal it sends. */
export default function ControllerSection({ cabling, dispatch, ui, onUiChange }: CablingViewProps) {
  const setup = cabling.controller;
  const device = getDevice(setup);
  const custom = setup.family === 'custom';
  const preset = setup.family && !custom ? getFamilyPortPx(setup.family, setup) : null;
  const change = (patch: ControllerPatch) => dispatch({ type: 'cabling/controller', patch });

  // The devices under their families, each with what one of its ports carries at this signal
  const models = getDeviceGroups().flatMap(({ family, devices }): SelectOption[] =>
    devices.length === 0
      ? [{ value: CUSTOM, label: family.label, secondary: 'own figures', group: '' }]
      : devices.map((d) => {
          const px = getFamilyPortPx(family.id, setup);
          return {
            value: `${family.id}|${d.id}`,
            label: d.name,
            // The closed field has no header over it, so it names the maker
            triggerLabel: `${family.vendor} ${d.name}`,
            group: family.label,
            secondary: px === null ? undefined : `${formatInt(px)} px`,
          };
        }),
  );
  const model = custom ? CUSTOM : setup.family ? `${setup.family}|${device?.id ?? ''}` : '';
  const rates = [...new Set([...FRAME_RATES, setup.frameRate])].sort((a, b) => a - b);
  const signal = `${formatDecimal(setup.frameRate)} Hz, ${setup.bitDepth} bit`;

  return (
    <CablingSection
      id="controller"
      title="Controller"
      summary={formatControllerSummary(setup)}
      required={!setup.family || (custom && setup.portPx === null)}
      ui={ui}
      onUiChange={onUiChange}
    >
      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>Model</span>
        <Select
          aria-label="Controller model"
          placeholder="Choose a controller"
          value={model}
          options={models}
          onChange={(value) => {
            const [family, id] = value.split('|') as [ControllerFamily, string];
            dispatch({ type: 'cabling/model', family, device: id || null });
          }}
        />
        <p className="text-caption text-fg-subtle">
          {preset === null ? `Pixels per port at ${signal}.` : `${formatInt(preset)} px per port at ${signal}.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-field">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Frame rate</span>
          <Select
            aria-label="Frame rate"
            value={String(setup.frameRate)}
            options={rates.map((rate) => ({ value: String(rate), label: `${rate} Hz` }))}
            onChange={(value) => change({ frameRate: Number(value) })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Bit depth</span>
          <Select
            aria-label="Bit depth"
            value={String(setup.bitDepth)}
            options={BIT_DEPTHS.map((depth) => ({ value: String(depth), label: `${depth} bit` }))}
            onChange={(value) => change({ bitDepth: Number(value) as BitDepth })}
          />
        </div>
      </div>

      {custom && (
        <div className="grid grid-cols-2 gap-field">
          <NumberField
            label="Ports"
            value={setup.custom.ports}
            max={MAX_PORTS}
            onChange={(ports) => change({ custom: { ports } })}
          />
          <NumberField
            label="Pixels per unit"
            value={setup.custom.totalPx ?? 0}
            onChange={(totalPx) => change({ custom: { totalPx } })}
            optional={{
              empty: setup.custom.totalPx === null,
              onClear: () => change({ custom: { totalPx: null } }),
              placeholder: 'No limit',
            }}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <NumberField
          label={custom ? 'Pixels per port' : 'Own pixels per port'}
          value={setup.portPx ?? 0}
          suffix="px"
          onChange={(portPx) => change({ portPx })}
          optional={{
            empty: setup.portPx === null,
            onClear: () => change({ portPx: null }),
            placeholder: custom ? 'Required' : 'Preset',
            warn: custom && setup.portPx === null,
          }}
        />
        {/* Two lines are kept for this, so that entering a figure moves nothing below */}
        <p className="min-h-8 text-caption text-fg-subtle">
          {setup.portPx !== null
            ? 'Your own limit. It does not follow frame rate or bit depth.'
            : custom
              ? 'No result until the limit of a port is entered.'
              : 'Empty: the figure of the controller at this signal.'}
        </p>
      </div>

      {custom && (
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>{"A port's load counts"}</span>
          <SegmentedControl
            aria-label="A port's load counts"
            size="sm"
            fullWidth
            value={setup.custom.countsRectangle ? 'rectangle' : 'panels'}
            options={COUNTS}
            onChange={(value) => change({ custom: { countsRectangle: value === 'rectangle' } })}
          />
        </div>
      )}

      <Switch checked={setup.lowLatency} onChange={(lowLatency) => change({ lowLatency })}>
        Low latency
      </Switch>
      <Switch checked={setup.backup} onChange={(backup) => change({ backup })}>
        Backup ports
      </Switch>
      <NumberField label="Units" value={setup.units} max={MAX_UNITS} onChange={(units) => change({ units })} />
    </CablingSection>
  );
}
