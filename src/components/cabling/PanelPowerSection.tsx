import { useRef, type KeyboardEvent } from 'react';
import {
  BUILT_IN_PANEL_PRESETS, OWN_PRESET_TEXT, OWN_VALUES_TEXT, PRESET_STATUS_TEXT, connectorChoices, dropPresetSource,
  formatPresetPower, matchPanelPreset,
} from '../../lib/cabling/panelPresets';
import { formatPanelSummary } from '../../lib/cabling/text';
import { leaveField } from '../../lib/domFocus';
import { weightCodec } from '../../lib/fieldCodecs';
import { formatDecimal } from '../../lib/projectionLayout';
import { useUnits } from '../../store/appSettingsStore';
import { markRevert } from '../../store/historyStamp';
import type { PanelPower, PanelPowerPreset } from '../../types/cabling';
import NumberField from '../NumberField';
import TextField from '../TextField';
import Select from '../ui/Select';
import { labelClass } from '../ui/styles';
import CablingSection from './CablingSection';
import { PANEL_NUMBERS } from './choices';
import { getScreenView } from './getScreenView';
import type { CablingViewProps } from './types';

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
  const units = useUnits();
  const panel = own.panelPower;
  const all = [...BUILT_IN_PANEL_PRESETS, ...presets];
  const match = matchPanelPreset(panel, all);
  const builtIn = BUILT_IN_PANEL_PRESETS.find((p) => p === match);

  const change = (patch: Partial<Omit<PanelPower, 'preset'>>) =>
    dispatch({ type: 'cabling/panelPower', id: screen.id, patch: dropPresetSource(panel, patch, all) });
  const optional = (key: 'maxW' | 'avgW' | 'weightKg' | 'makerChain230' | 'makerChain120', placeholder: string) => ({
    value: panel[key] ?? 0,
    optional: { empty: panel[key] === null, onClear: () => change({ [key]: null }), placeholder },
  });
  // A change of any value drops the preset, so Escape puts back the whole panel, not only the value
  const atFocus = useRef({ id: screen.id, panelPower: panel });
  const revertible = {
    onFocus: () => {
      atFocus.current = { id: screen.id, panelPower: panel };
    },
    onRevert: () => dispatch({ type: 'cabling/panelRestore', ...atFocus.current }),
  };
  const putBack = () => {
    // Nothing of the edit stays to undo
    markRevert();
    revertible.onRevert();
  };
  const onSourceKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    // Claimed only when there is something to put back, as in the number fields
    if (panel !== atFocus.current.panelPower) {
      e.preventDefault();
      putBack();
    }
    leaveField(e.target as HTMLElement);
  };

  const group = (heading: string, list: readonly PanelPowerPreset[]) =>
    list.map((preset) => ({
      value: preset.id,
      label: preset.name,
      secondary: formatPresetPower(preset.power),
      disabled: preset.power.maxW === null,
      group: heading,
    }));
  // The own ones first, as in the list of Settings
  const options = [
    ...group('Your presets', presets),
    ...group('Built-in', BUILT_IN_PANEL_PRESETS),
    ...(onManagePresets ? [{ value: MANAGE, label: 'Manage presets...', group: '' }] : []),
  ];
  const connectors = connectorChoices(panel.connectorA);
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
        {/*
          Always as tall as the longest note: a changed value drops the preset and its note, and the fields below
          must stay where they are
        */}
        <div className="grid text-caption text-fg-subtle">
          {BUILT_IN_PANEL_PRESETS.map((preset) => (
            <p key={preset.id} className={`col-start-1 row-start-1 ${preset === builtIn ? '' : 'invisible'}`}>
              {PRESET_STATUS_TEXT[preset.status]}
              {preset.note && ` ${preset.note}`}
            </p>
          ))}
          <p className={`col-start-1 row-start-1 ${panel.preset === '' && panel.maxW !== null ? '' : 'invisible'}`}>
            {OWN_VALUES_TEXT}
          </p>
          <p className={`col-start-1 row-start-1 ${match && !builtIn ? '' : 'invisible'}`}>{OWN_PRESET_TEXT}</p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <NumberField
          {...PANEL_NUMBERS.maxW}
          {...revertible}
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
          {...PANEL_NUMBERS.avgW}
          {...revertible}
          onChange={(value) => change({ avgW: value })}
          {...optional('avgW', 'Not given')}
        />
        <NumberField
          {...PANEL_NUMBERS.weightKg}
          {...revertible}
          codec={weightCodec(units)}
          onChange={(value) => change({ weightKg: value })}
          {...optional('weightKg', 'Not given')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>{"Maker's panels per circuit (optional)"}</span>
        <div className="grid grid-cols-2 gap-field">
          <NumberField
            {...PANEL_NUMBERS.makerChain230}
            {...revertible}
            onChange={(value) => change({ makerChain230: value })}
            {...optional('makerChain230', 'Not given')}
          />
          <NumberField
            {...PANEL_NUMBERS.makerChain120}
            {...revertible}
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
          {...PANEL_NUMBERS.powerFactor}
          {...revertible}
          value={panel.powerFactor}
          onChange={(powerFactor) => change({ powerFactor })}
        />
      </div>
      <div onFocus={revertible.onFocus} onKeyDown={onSourceKey}>
        <TextField
          label="Source, printed"
          value={panel.source}
          maxLength={100}
          // The old text typed again is no change: the preset it came with is back
          onChange={(source) => (source === atFocus.current.panelPower.source ? putBack() : change({ source }))}
        />
      </div>
    </CablingSection>
  );
}
