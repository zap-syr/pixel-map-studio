import { formatSupplySummary } from '../../lib/cabling/text';
import type { SupplySetup } from '../../types/cabling';
import NumberField from '../NumberField';
import SegmentedControl from '../ui/SegmentedControl';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import CablingSection from './CablingSection';
import type { CablingViewProps } from './types';

const VOLTAGES = [100, 110, 115, 120, 127, 200, 208, 220, 230, 240];
const PHASES = [
  { value: '1', label: 'Single' },
  { value: '3', label: 'Three' },
];

/** The mains of the project. */
export default function SupplySection({ cabling, dispatch, ui, onUiChange }: CablingViewProps) {
  const supply = cabling.supply;
  const change = (patch: Partial<SupplySetup>) => dispatch({ type: 'cabling/supply', patch });
  const voltages = [...new Set([...VOLTAGES, supply.voltage])].sort((a, b) => a - b);
  return (
    <CablingSection
      id="supply"
      title="Supply"
      summary={formatSupplySummary(supply)}
      ui={ui}
      onUiChange={onUiChange}
    >
      <div className="grid grid-cols-2 gap-field">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Voltage</span>
          <Select
            aria-label="Voltage"
            value={String(supply.voltage)}
            options={voltages.map((v) => ({ value: String(v), label: `${v} V` }))}
            onChange={(value) => change({ voltage: Number(value) })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Phases</span>
          <SegmentedControl
            aria-label="Phases"
            fullWidth
            value={String(supply.phases)}
            options={PHASES}
            onChange={(value) => change({ phases: value === '3' ? 3 : 1 })}
          />
        </div>
        <NumberField
          label="Breaker"
          suffix="A"
          integer={false}
          max={10_000}
          value={supply.breakerA}
          onChange={(breakerA) => change({ breakerA })}
        />
        <NumberField
          label="Cable limit"
          suffix="A"
          integer={false}
          max={10_000}
          value={supply.cableA}
          onChange={(cableA) => change({ cableA })}
        />
        <NumberField
          label="Load up to"
          suffix="%"
          max={100}
          value={supply.loadPercent}
          onChange={(loadPercent) => change({ loadPercent })}
        />
      </div>
    </CablingSection>
  );
}
