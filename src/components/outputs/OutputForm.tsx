import { useId, useRef, useState } from 'react';
import { isSingleLineInput } from '../../lib/domFocus';
import { confirmsField } from '../../lib/fieldKeys';
import { formatCount } from '../../lib/names';
import {
  MAX_OUTPUTS,
  MAX_OUTPUT_SIDE,
  MIN_OUTPUT_SIDE,
  OUTPUT_FORMATS,
  REFRESH_RATES,
  getOutputFormat,
  type AddOutputsRequest,
  type OutputFormatKey,
} from '../../lib/outputMap/formats';
import { loadLastAdd, saveLastAdd } from '../../lib/outputMap/lastAdd';
import NumberField from '../NumberField';
import Button from '../ui/Button';
import Select, { type SelectOption } from '../ui/Select';
import { fieldClass, labelClass } from '../ui/styles';

export interface OutputFormValues {
  name: string;
  count: number;
  width: number;
  height: number;
  refreshHz: number;
}

interface OutputFormProps {
  /** `add` asks for a count, `edit` for the name of the one output. */
  mode: 'add' | 'edit';
  initial: OutputFormValues;
  /** How many outputs the map can still take. */
  room?: number;
  onSubmit: (values: OutputFormValues) => void;
  onCancel?: () => void;
  /** For a form that is not in a popover: Enter in a field leaves it for the button, not for the page. */
  enterToButton?: boolean;
}

const FORMAT_OPTIONS: SelectOption<OutputFormatKey>[] = [
  ...OUTPUT_FORMATS.map((f) => ({
    value: f.key,
    label: f.label,
    secondary: `${f.width} x ${f.height}`,
    triggerLabel: `${f.label} - ${f.width} x ${f.height}`,
  })),
  { value: 'custom', label: 'Custom...', triggerLabel: 'Custom' },
];

interface AddOutputsFormProps {
  room?: number;
  onSubmit: (request: AddOutputsRequest) => void;
  enterToButton?: boolean;
}

/** The form of new outputs, starting from what it was last used with on this computer. */
export function AddOutputsForm({ room, onSubmit, enterToButton }: AddOutputsFormProps) {
  const [initial] = useState(() => ({ name: '', ...loadLastAdd() }));
  return (
    <OutputForm
      mode="add"
      initial={initial}
      room={room}
      enterToButton={enterToButton}
      onSubmit={(values) => {
        saveLastAdd(values);
        onSubmit(values);
      }}
    />
  );
}

/** Count (or name), refresh rate and format of outputs: the card of an empty map, the Add and the Edit popover. */
export default function OutputForm({ mode, initial, room = MAX_OUTPUTS, onSubmit, onCancel, enterToButton }: OutputFormProps) {
  const [values, setValues] = useState(initial);
  const submitRef = useRef<HTMLButtonElement | null>(null);
  const [format, setFormat] = useState<OutputFormatKey>(() => getOutputFormat(initial));
  const nameId = useId();
  const rateId = useId();
  const formatId = useId();
  const set = (patch: Partial<OutputFormValues>) => setValues((v) => ({ ...v, ...patch }));
  // A loaded output may have a rate of its own, such as 59.94
  const rates = [...new Set<number>([...REFRESH_RATES, initial.refreshHz])].sort((a, b) => a - b);
  const count = Math.min(values.count, room);
  const full = mode === 'add' && room < 1;

  return (
    <form
      className="flex w-72 flex-col gap-field"
      onSubmit={(e) => {
        e.preventDefault();
        if (!full) onSubmit({ ...values, count });
      }}
      onKeyDown={(e) => {
        // A field that cannot use its text has claimed the Enter and keeps the focus (see lib/fieldKeys.ts)
        if (!enterToButton || !confirmsField(e.nativeEvent) || !isSingleLineInput(e.target)) return;
        e.preventDefault();
        submitRef.current?.focus();
      }}
    >
      {mode === 'edit' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className={labelClass}>
            Name
          </label>
          <input
            id={nameId}
            type="text"
            value={values.name}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => set({ name: e.target.value })}
            className={`${fieldClass} h-control`}
          />
        </div>
      )}
      <div className="flex gap-field">
        {mode === 'add' && (
          // Room for two digits beside the stepper
          <div className="w-24 shrink-0">
            <NumberField label="Count" value={Math.max(1, count)} onChange={(n) => set({ count: n })} min={1} max={Math.max(1, room)} disabled={full} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor={rateId} className={labelClass}>
            Refresh rate
          </label>
          <Select
            id={rateId}
            value={String(values.refreshHz)}
            options={rates.map((hz) => ({ value: String(hz), label: `${hz} Hz` }))}
            onChange={(hz) => set({ refreshHz: Number(hz) })}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={formatId} className={labelClass}>
          Format
        </label>
        <Select
          id={formatId}
          value={format}
          options={FORMAT_OPTIONS}
          onChange={(key) => {
            setFormat(key);
            const preset = OUTPUT_FORMATS.find((f) => f.key === key);
            if (preset) set({ width: preset.width, height: preset.height });
          }}
        />
      </div>
      {format === 'custom' && (
        <div className="grid grid-cols-2 gap-field">
          <NumberField label="Width" value={values.width} onChange={(width) => set({ width })} min={MIN_OUTPUT_SIDE} max={MAX_OUTPUT_SIDE} suffix="px" />
          <NumberField label="Height" value={values.height} onChange={(height) => set({ height })} min={MIN_OUTPUT_SIDE} max={MAX_OUTPUT_SIDE} suffix="px" />
        </div>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button ref={submitRef} type="submit" variant="primary" disabled={full} className={onCancel ? '' : 'w-full'}>
          {mode === 'edit' ? 'Apply' : full ? `${MAX_OUTPUTS} outputs is the limit` : `Add ${formatCount(count, 'output')}`}
        </Button>
      </div>
    </form>
  );
}
