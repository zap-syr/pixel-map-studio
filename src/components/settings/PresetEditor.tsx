import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft } from 'lucide-react';
import { connectorChoices } from '../../lib/cabling/panelPresets';
import { isSingleLineInput, leaveField } from '../../lib/domFocus';
import { weightCodec } from '../../lib/fieldCodecs';
import { MAX_NAME_LENGTH } from '../../lib/fileFields';
import { formatDecimal } from '../../lib/projectionLayout';
import { useUnits } from '../../store/appSettingsStore';
import { panelPresetStore, usePresetsUnsaved } from '../../store/panelPresetStore';
import type { PanelPowerPreset } from '../../types/cabling';
import { PANEL_NUMBERS } from '../cabling/choices';
import NumberField from '../NumberField';
import TextField from '../TextField';
import Button from '../ui/Button';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import Tooltip from '../ui/Tooltip';

type Power = PanelPowerPreset['power'];
type OptionalKey = 'maxW' | 'avgW' | 'weightKg' | 'makerChain230' | 'makerChain120';

interface PresetEditorProps {
  preset: PanelPowerPreset;
  /** A preset made just now is named first; one opened from the list is not renamed by a stray key. */
  isNew: boolean;
  onBack: () => void;
}

/** The values of one own preset. Each is stored as it is typed; only the name waits for the field to be left. */
export default function PresetEditor({ preset, isNew, onBack }: PresetEditorProps) {
  const { id, power } = preset;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const unsaved = usePresetsUnsaved();
  const units = useUnits();
  // What was typed into Name and is not stored yet, else the field follows the preset, also a rename in another
  // tab. A ref too: leaving the field follows the key that drops the typing at once
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef<string | null>(null);
  const type = (text: string | null) => {
    typed.current = text;
    setDraft(text);
  };

  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>(isNew ? 'input' : 'button')?.focus();
  }, [isNew]);

  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  });
  // One step per Escape: the field, then the list, then the window. On the document, so that a field or an open
  // list takes its own first and the window of Settings comes after
  useEffect(() => {
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isSingleLineInput(e.target)) leaveField(e.target);
      else if (e.defaultPrevented) return;
      else back.current();
      e.preventDefault();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, []);

  const change = (patch: Partial<Power>) => panelPresetStore.update(id, preset.name, { ...power, ...patch });

  // Stored with every key, a name would lose its spaces and be numbered as a copy of another on the way
  const commitName = () => {
    if (typed.current === null) return;
    // A taken name gets a copy number
    panelPresetStore.update(id, typed.current.trim() || preset.name, power);
    type(null);
  };
  const onNameKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') commitName();
    else if (e.key === 'Escape') type(null);
  };

  const number = (key: OptionalKey) => ({
    ...PANEL_NUMBERS[key],
    value: power[key] ?? 0,
    onChange: (value: number) => change({ [key]: value }),
    optional: {
      empty: power[key] === null,
      onClear: () => change({ [key]: null }),
      placeholder: '',
      required: key === 'maxW',
    },
  });

  return (
    <div ref={rootRef} className="flex flex-col gap-2.5">
      <div className="-mt-1.5 flex h-7 items-center gap-3">
        <Button variant="ghost" size="sm" className="-ml-2 w-30" icon={<ChevronLeft size={16} aria-hidden />} onClick={onBack}>
          Panel presets
        </Button>
        <Tooltip content={preset.name} onlyWhenTruncated className="min-w-0 flex-1">
          <h4 className="truncate text-body font-semibold text-fg">{preset.name}</h4>
        </Tooltip>
      </div>

      <div className="grid grid-cols-2 gap-x-7.5">
        <div onBlur={commitName} onKeyDown={onNameKey}>
          <TextField label="Name" value={draft ?? preset.name} maxLength={MAX_NAME_LENGTH} onChange={type} />
        </div>
        <TextField label="Source, printed" value={power.source} maxLength={100} onChange={(source) => change({ source })} />
      </div>

      <div className="grid grid-cols-2 gap-x-7.5">
        <div className="grid grid-cols-2 gap-2">
          <NumberField {...number('maxW')} />
          <NumberField {...number('avgW')} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField {...number('weightKg')} codec={weightCodec(units)} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className={labelClass}>Connector</span>
            <Select
              aria-label="Connector"
              value={String(power.connectorA)}
              options={connectorChoices(power.connectorA).map((a) => ({ value: String(a), label: `${formatDecimal(a)} A` }))}
              onChange={(value) => change({ connectorA: Number(value) })}
            />
          </div>
        </div>
      </div>

      <div className="w-36.5">
        <NumberField
          {...PANEL_NUMBERS.powerFactor}
          value={power.powerFactor}
          onChange={(powerFactor) => change({ powerFactor })}
        />
      </div>

      <div className="flex w-75 flex-col gap-1.5">
        <h4 className="text-body font-semibold text-fg">{"Maker's panels per circuit (optional)"}</h4>
        <div className="grid grid-cols-2 gap-2">
          <NumberField {...number('makerChain230')} suffix="panels" />
          <NumberField {...number('makerChain120')} suffix="panels" />
        </div>
      </div>

      <p role="status" className={`text-caption ${unsaved ? 'text-warning' : 'text-fg-subtle'}`}>
        {unsaved
          ? 'Not saved: the storage is full or blocked. Your presets last until the app closes.'
          : power.maxW === null
            ? 'The preset is kept, listed as "no max power", and cannot be chosen for a screen until the value is entered. A value is never guessed.'
            : 'A project keeps a copy of these values: screens already set up do not change.'}
      </p>
    </div>
  );
}
