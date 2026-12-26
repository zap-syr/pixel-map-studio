import { formatSupplySummary } from '../../lib/cabling/text';
import type { SupplySetup } from '../../types/cabling';
import NumberField from '../NumberField';
import SegmentedControl from '../ui/SegmentedControl';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import CablingSection from './CablingSection';
import { PHASE_CHOICES, SUPPLY_NUMBERS, voltageOptions } from './choices';
import type { CablingViewProps } from './types';

/** The mains of the project. */
export default function SupplySection({ cabling, dispatch, ui, onUiChange }: CablingViewProps) {
  const supply = cabling.supply;
  const change = (patch: Partial<SupplySetup>) => dispatch({ type: 'cabling/supply', patch });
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
            options={voltageOptions(supply.voltage)}
            onChange={(value) => change({ voltage: Number(value) })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Phases</span>
          <SegmentedControl
            aria-label="Phases"
            fullWidth
            value={String(supply.phases)}
            options={PHASE_CHOICES}
            onChange={(value) => change({ phases: value === '3' ? 3 : 1 })}
          />
        </div>
        <NumberField {...SUPPLY_NUMBERS.breakerA} value={supply.breakerA} onChange={(breakerA) => change({ breakerA })} />
        <NumberField {...SUPPLY_NUMBERS.cableA} value={supply.cableA} onChange={(cableA) => change({ cableA })} />
        <NumberField
          {...SUPPLY_NUMBERS.loadPercent}
          value={supply.loadPercent}
          onChange={(loadPercent) => change({ loadPercent })}
        />
      </div>
    </CablingSection>
  );
}
