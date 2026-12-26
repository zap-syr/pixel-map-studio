import { useState } from 'react';
import { factoryCablingDefaults } from '../../lib/cabling/newProject';
import { stableJson } from '../../lib/projectChanges';
import { appSettings, useAppSettings, type SettingsPatch } from '../../store/appSettingsStore';
import { usePanelPresets } from '../../store/panelPresetStore';
import type { CablingDefaults } from '../../types/cabling';
import {
  PHASE_CHOICES, SUPPLY_NUMBERS, modelOptions, modelValue, readModelValue, voltageOptions,
} from '../cabling/choices';
import NumberField from '../NumberField';
import SegmentedControl from '../ui/SegmentedControl';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import Switch from '../ui/Switch';
import PresetEditor from './PresetEditor';
import PresetList from './PresetList';
import SectionFrame from './SectionFrame';

const NOT_CHOSEN = 'none';

const change = (cabling: NonNullable<SettingsPatch['cabling']>) => appSettings.update({ cabling });

/** What the cabling of a new project starts with. */
function NewProjectFields({ value }: { value: CablingDefaults }) {
  const { supply } = value;
  const changeSupply = (patch: Partial<CablingDefaults['supply']>) => change({ supply: patch });
  return (
    <div className="flex w-75 shrink-0 flex-col gap-2">
      <div>
        <h4 className="text-body font-semibold text-fg">New projects start with</h4>
        <p className="text-caption text-fg-subtle">A project keeps its own values in Cabling.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>Controller model</span>
        <Select
          aria-label="Controller model"
          placeholder="Not chosen"
          value={modelValue(value.family, value.device ?? undefined)}
          options={[{ value: NOT_CHOSEN, label: 'Not chosen' }, ...modelOptions()]}
          onChange={(model) => change(model === NOT_CHOSEN ? { family: null, device: null } : readModelValue(model))}
        />
      </div>
      <Switch checked={value.backup} onChange={(backup) => change({ backup })} className="self-start">
        Backup ports
      </Switch>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Voltage</span>
          <Select
            aria-label="Voltage"
            value={String(supply.voltage)}
            options={voltageOptions(supply.voltage)}
            onChange={(voltage) => changeSupply({ voltage: Number(voltage) })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Phases</span>
          <SegmentedControl
            aria-label="Phases"
            fullWidth
            value={String(supply.phases)}
            options={PHASE_CHOICES}
            onChange={(phases) => changeSupply({ phases: phases === '3' ? 3 : 1 })}
          />
        </div>
        <NumberField
          {...SUPPLY_NUMBERS.breakerA}
          value={supply.breakerA}
          onChange={(breakerA) => changeSupply({ breakerA })}
        />
        <NumberField {...SUPPLY_NUMBERS.cableA} value={supply.cableA} onChange={(cableA) => changeSupply({ cableA })} />
        <NumberField
          {...SUPPLY_NUMBERS.loadPercent}
          value={supply.loadPercent}
          onChange={(loadPercent) => changeSupply({ loadPercent })}
        />
      </div>
    </div>
  );
}

export default function CablingSettingsSection() {
  const { cabling } = useAppSettings();
  const presets = usePanelPresets();
  const [open, setOpen] = useState<{ id: string; isNew: boolean } | null>(null);
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  const editing = open && presets.find((p) => p.id === open.id);
  const factory = factoryCablingDefaults();

  // The defaults only: the presets are the user's own work
  const reset = () => {
    const before = cabling;
    change(factory);
    return () => change(before);
  };

  return (
    <SectionFrame
      title="Cabling"
      values={[cabling, presets]}
      isDefault={Boolean(editing) || stableJson(cabling) === stableJson(factory)}
      onReset={reset}
      message="Cabling is back to the defaults. Panel presets are kept."
    >
      {(offer) =>
        open && editing ? (
          <PresetEditor
            key={editing.id}
            preset={editing}
            isNew={open.isNew}
            onBack={() => {
              setCameFrom(editing.id);
              setOpen(null);
            }}
          />
        ) : (
          <div className="flex h-full gap-7.5 pb-2">
            <NewProjectFields value={cabling} />
            <PresetList
              presets={presets}
              focusId={cameFrom}
              onEdit={(id, isNew) => setOpen({ id, isNew })}
              offer={offer}
            />
          </div>
        )
      }
    </SectionFrame>
  );
}
