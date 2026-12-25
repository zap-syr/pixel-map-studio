import {
  BUILT_IN_PANEL_PRESETS, PRESET_STATUS_TEXT, matchPanelPreset,
} from '../../lib/cabling/panelPresets';
import { formatPanelSummary } from '../../lib/cabling/text';
import { formatDecimal } from '../../lib/projectionLayout';
import type { PanelPower, PanelPowerPreset } from '../../types/cabling';
import NumberField from '../NumberField';
import TextField from '../TextField';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import CablingSection from './CablingSection';
import { getScreenView } from './getScreenView';
import type { CablingViewProps } from './types';

const CONNECTORS = [10, 13, 16, 20, 32, 63];
const MANAGE = 'manage';

export interface PanelPowerSectionProps extends CablingViewProps {
  /** The user's own presets; they are made and edited in Settings. */
  presets: readonly PanelPowerPreset[];
  /** Opens Settings at the presets; without it the list has no such entry. */
  onManagePresets?: () => void;
}

/** The power data of one panel of this screen: a copy of a preset, or entered here. */
export default function PanelPowerSection(props: PanelPowerSectionProps) {
  const { dispatch, ui, onUiChange, presets, onManagePresets } = props;
  const { screen, own } = getScreenView(props);
  const panel = own.panelPower;
  const all = [...BUILT_IN_PANEL_PRESETS, ...presets];
  const match = matchPanelPreset(panel, all);
  const builtIn = BUILT_IN_PANEL_PRESETS.find((p) => p === match);

  const change = (patch: Partial<Omit<PanelPower, 'preset'>>) =>
    dispatch({ type: 'cabling/panelPower', id: screen.id, patch });
  const optional = (key: 'maxW' | 'avgW' | 'weightKg' | 'makerChain230' | 'makerChain120', placeholder: string) => ({
    value: panel[key] ?? 0,
    optional: { empty: panel[key] === null, onClear: () => change({ [key]: null }), placeholder },
  });

  const options = [
    ...all.map((preset) => ({
      value: preset.id,
      label: preset.name,
      secondary: preset.power.maxW === null ? 'no max power' : `${formatDecimal(preset.power.maxW)} W`,
      disabled: preset.power.maxW === null,
    })),
    ...(onManagePresets ? [{ value: MANAGE, label: 'Manage presets...' }] : []),
  ];
  const connectors = [...new Set([...CONNECTORS, panel.connectorA])].sort((a, b) => a - b);
  const maxW = optional('maxW', 'Required');

  return (
    <CablingSection
      id="panel"
      title="Panel power"
      summary={formatPanelSummary(panel)}
      required={panel.maxW === null}
      ui={ui}
      onUiChange={onUiChange}
    >
      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>Preset</span>
        <Select
          aria-label="Preset"
          placeholder={panel.preset || (panel.maxW === null ? 'Choose a panel' : 'Own values')}
          value={match?.id ?? ''}
          options={options}
          onChange={(id) => {
            if (id === MANAGE) {
              onManagePresets?.();
              return;
            }
            const preset = all.find((p) => p.id === id);
            if (preset) dispatch({ type: 'cabling/panelPreset', id: screen.id, preset });
          }}
        />
        {builtIn && (
          <p className="text-caption text-fg-subtle">
            {PRESET_STATUS_TEXT[builtIn.status]}
            {builtIn.note && ` ${builtIn.note}`}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <NumberField
          label="Max power"
          suffix="W"
          integer={false}
          min={0.1}
          max={100_000}
          value={maxW.value}
          onChange={(value) => change({ maxW: value })}
          optional={{ ...maxW.optional, warn: panel.maxW === null }}
        />
        {panel.maxW === null && (
          <p className="text-caption text-warning">Required. Take the maximum from the data sheet.</p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-field">
        <NumberField
          label="Average (optional)"
          suffix="W"
          integer={false}
          min={0}
          max={100_000}
          onChange={(value) => change({ avgW: value })}
          {...optional('avgW', 'Not given')}
        />
        <NumberField
          label="Weight (optional)"
          suffix="kg"
          integer={false}
          min={0}
          max={10_000}
          onChange={(value) => change({ weightKg: value })}
          {...optional('weightKg', 'Not given')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>{"Maker's panels per circuit (optional)"}</span>
        <div className="grid grid-cols-2 gap-field">
          <NumberField
            label="At 230 V"
            max={10_000}
            onChange={(value) => change({ makerChain230: value })}
            {...optional('makerChain230', 'Not given')}
          />
          <NumberField
            label="At 120 V"
            max={10_000}
            onChange={(value) => change({ makerChain120: value })}
            {...optional('makerChain120', 'Not given')}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-field">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className={labelClass}>Connector</span>
          <Select
            aria-label="Connector"
            value={String(panel.connectorA)}
            options={connectors.map((a) => ({ value: String(a), label: `${formatDecimal(a)} A` }))}
            onChange={(value) => change({ connectorA: Number(value) })}
          />
        </div>
        <NumberField
          label="Power factor"
          integer={false}
          min={0.1}
          max={1}
          step={0.01}
          digits={2}
          value={panel.powerFactor}
          onChange={(powerFactor) => change({ powerFactor })}
        />
      </div>
      <TextField
        label="Source, printed"
        value={panel.source}
        maxLength={100}
        onChange={(source) => change({ source })}
      />
    </CablingSection>
  );
}
