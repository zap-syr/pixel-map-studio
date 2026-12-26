// Panel power presets: the built-in ones, and the file format of the user's own ones (also the form they are
// stored in). Figures and sources: design/cabling-panels-power.md of the notes repository, read 2026-12-25. Pure.
import type { PanelPower, PanelPowerPreset } from '../../types/cabling';
import { PROJECT_APP_ID } from '../../types/project';
import { nextCopyName } from '../copyName';
import { isObject, readString, type IdFactory } from '../fileFields';
import { formatCount, nextNumberedName } from '../names';
import { formatDecimal } from '../projectionLayout';
import { createPanelPower } from './defaults';
import { readPanelPower } from './validate';

/** Where the figures of a built-in preset were read. */
export type PresetStatus = 'maker' | 'third-party' | 'secondary';

export const PRESET_STATUS_TEXT: Record<PresetStatus, string> = {
  maker: 'From a document of the maker. Check it against the data sheet of your panel.',
  'third-party': 'From a document of the maker on another site. Check it against the data sheet of your panel.',
  secondary: 'Not from the maker. Check it against the data sheet of your panel.',
};

export interface BuiltInPanelPreset extends PanelPowerPreset {
  status: PresetStatus;
  note: string | null; // What else is known and matters
}

function builtIn(
  id: string,
  name: string,
  status: PresetStatus,
  values: Partial<PanelPower>,
  note: string | null = null,
): BuiltInPanelPreset {
  const { preset: _, ...power } = createPanelPower(values);
  return { id: `builtin:${id}`, name, status, note, power };
}

/** The maximum is per panel; the source is printed with the plan, so it says when the maker is not behind a figure. */
export const BUILT_IN_PANEL_PRESETS: readonly BuiltInPanelPreset[] = [
  builtIn('roe-bp2v2', 'ROE Black Pearl BP2V2', 'maker', {
    maxW: 190, avgW: 95, weightKg: 9.35, makerChain230: 20, makerChain120: 10,
    source: 'ROE brochure, Feb 2024; panels per circuit: ROE manual v1.8, third-party copy',
  }, 'Other ROE documents give 185 or 160 W.'),
  builtIn('roe-cb5-mkii', 'ROE Carbon CB5 MKII', 'maker', {
    maxW: 480, avgW: 240, weightKg: 13.6, source: 'ROE brochure, Apr 2026',
  }, 'The first generation draws more.'),
  builtIn('roe-rb26f', 'ROE Ruby RB2.6F', 'maker', {
    maxW: 210, avgW: 105, weightKg: 8.1, source: 'ROE brochure, Sep 2025',
  }),
  builtIn('roe-gp26', 'ROE Graphite GP2.6', 'maker', {
    maxW: 320, avgW: 160, weightKg: 9, source: 'ROE brochure, Mar 2026',
  }),
  builtIn('absen-pl25-pro-v2', 'Absen PL2.5 Pro V2', 'maker', {
    maxW: 170, avgW: 58, weightKg: 7.8, makerChain230: 14, makerChain120: 7,
    source: 'Absen PL V2 sheet, Apr 2025; panels per circuit: manual, third-party copy',
  }),
  builtIn('absen-pl29-pro-v2', 'Absen PL2.9 Pro V2', 'maker', {
    maxW: 153, avgW: 51, weightKg: 8, makerChain230: 14, makerChain120: 7,
    source: 'Absen PL V2 sheet, Apr 2025; panels per circuit: manual, third-party copy',
  }, 'The manual gives 180 W.'),
  builtIn('absen-pl39-pro-v2', 'Absen PL3.9 Pro V2', 'maker', {
    maxW: 200, avgW: 67, weightKg: 8, makerChain230: 14, makerChain120: 7,
    source: 'Absen PL V2 sheet, Apr 2025; panels per circuit: manual, third-party copy',
  }, 'The manual gives 180 W.'),
  builtIn('infiled-or39-mk2', 'INFiLED OR3.9mk2 Ultra', 'maker', {
    maxW: 360, avgW: 120, weightKg: 12.5, source: 'INFiLED product page, Dec 2026',
  }),
  builtIn('unilumin-upad-iv-26', 'Unilumin Upad IV 2.6', 'secondary', {
    maxW: 120, avgW: 40, weightKg: 6.3, source: '4Wall rental listing, not a document of the maker, Dec 2026',
  }),
];

const VALUES = Object.keys(createPanelPower()).filter((key) => key !== 'preset') as (keyof PanelPowerPreset['power'])[];

/** Said under the preset once the values are no preset's. */
export const OWN_VALUES_TEXT = 'Your own values. Check them against the data sheet of your panel.';
/** Under a preset that the user has saved. */
export const OWN_PRESET_TEXT = 'Your own preset. Check its values against the data sheet of your panel.';

/** The figures printed beside the source. The connector and the power factor are not figures of a source. */
const SOURCED = ['maxW', 'avgW', 'weightKg', 'makerChain230', 'makerChain120'] as const;

type PanelPatch = Partial<Omit<PanelPower, 'preset'>>;

/**
 * A change of the panel data as it is to be stored. The source of a preset speaks of its figures, so it goes with
 * the change of one of them; a typed source stays.
 */
export function dropPresetSource(
  panel: PanelPower,
  patch: PanelPatch,
  presets: readonly PanelPowerPreset[],
): PanelPatch {
  const changed = SOURCED.some((key) => key in patch && patch[key] !== panel[key]);
  const fromPreset = panel.source !== '' && presets.some((p) => p.power.source === panel.source);
  return changed && fromPreset ? { ...patch, source: '' } : patch;
}

/** The preset the values of a screen are still a copy of, null when they are its own. */
export function matchPanelPreset<P extends PanelPowerPreset>(panel: PanelPower, presets: readonly P[]): P | null {
  return presets.find((p) => p.name === panel.preset && VALUES.every((key) => p.power[key] === panel[key])) ?? null;
}

/** The maximum of a preset as the lists name it. */
export const formatPresetPower = ({ maxW }: PanelPowerPreset['power']): string =>
  maxW === null ? 'no max power' : `${formatDecimal(maxW)} W`;

/** The same in the rows of the Settings window, which have no column header to say what the figure is. */
export const formatPresetRow = (power: PanelPowerPreset['power']): string =>
  power.maxW === null ? formatPresetPower(power) : `${formatPresetPower(power)} max`;

/** The mains connectors to choose from, with the value in use where it is none of them. */
export const connectorChoices = (current: number): number[] =>
  [...new Set([10, 13, 16, 20, 32, 63, current])].sort((a, b) => a - b);

// ---------- Own presets ----------

export const PRESET_FILE_TYPE = 'panel-presets';
export const PRESET_FILE_VERSION = 1;
export const PRESET_FILE_NAME = 'panel-presets.json';
/** Far above any real list; a damaged file must not fill the storage. */
export const MAX_PRESETS = 500;

export function serializePresets(presets: readonly PanelPowerPreset[]): string {
  return JSON.stringify(
    {
      app: PROJECT_APP_ID,
      type: PRESET_FILE_TYPE,
      version: PRESET_FILE_VERSION,
      presets: presets.map(({ id, name, power }) => ({ id, name, ...power })),
    },
    null,
    2,
  );
}

/** A name of its own: the given one, or the next copy of it; a blank one becomes "Preset N". */
export function uniquePresetName(name: string, taken: readonly string[]): string {
  const trimmed = name.trim();
  if (!trimmed) return nextNumberedName('Preset', taken);
  return taken.includes(trimmed) ? nextCopyName(trimmed, taken) : trimmed;
}

export type PresetFileResult =
  // `over`: entries past the longest list there can be, which are not read
  | { ok: true; presets: PanelPowerPreset[]; over: number; warnings: string[] }
  | { ok: false; error: string };

/** Far above the size of a full list; a larger file is not read at all. */
export const MAX_PRESET_FILE_BYTES = 2_000_000;

/** What is said after the import of a file. `unsaved`: the storage did not take the presets. */
export function describeImport(
  fileName: string,
  result:
    | { ok: true; added: number; full: number; unsaved?: boolean; warnings: string[] }
    | { ok: false; error: string },
): { kind: 'error' | 'info'; text: string } {
  if (!result.ok) {
    return { kind: 'error', text: `${fileName} was not imported: ${result.error}. Your presets did not change.` };
  }
  const { added, full, unsaved, warnings } = result;
  const lines = [
    added > 0
      ? `${formatCount(added, 'preset')} imported.`
      : full > 0
        ? 'Nothing was imported.'
        : 'Nothing to import: these presets are in the list already.',
  ];
  if (full > 0) lines.push(`${formatCount(full, 'preset')} did not fit: the list holds ${MAX_PRESETS}.`);
  // Said first of the rest: it takes all of the import back at the next start
  if (unsaved) lines.push('Not saved: they last until the app closes.');
  if (warnings.length > 0) lines.push(warnings[0]!);
  if (warnings.length > 1) lines.push(`${formatCount(warnings.length - 1, 'more warning')}.`);
  return { kind: unsaved ? 'error' : 'info', text: lines.join(' ') };
}

/**
 * Entries without the maximum power are kept: they are listed, but cannot be chosen. An error says why, to follow
 * the name of the file ("panels.json was not imported: it is ...").
 */
export function parsePresets(text: string, newId: IdFactory): PresetFileResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'it is not valid JSON' };
  }
  if (!isObject(raw) || raw.app !== PROJECT_APP_ID || raw.type !== PRESET_FILE_TYPE) {
    return { ok: false, error: 'it is not a ScreenMap Studio panel preset file' };
  }
  if (typeof raw.version !== 'number' || raw.version > PRESET_FILE_VERSION) {
    return { ok: false, error: 'it was saved by a newer version of ScreenMap Studio' };
  }
  if (!Array.isArray(raw.presets)) return { ok: false, error: 'it has no list of presets' };

  const presets: PanelPowerPreset[] = [];
  const warnings: string[] = [];
  const ids = new Set<string>();
  for (const entry of raw.presets.slice(0, MAX_PRESETS)) {
    if (!isObject(entry) || readString(entry.name, '').trim() === '') {
      warnings.push('A preset without a name was skipped.');
      continue;
    }
    const reset: string[] = [];
    const { preset: _, ...power } = readPanelPower(entry, reset);
    const name = uniquePresetName(readString(entry.name, ''), presets.map((p) => p.name));
    const id = typeof entry.id === 'string' && entry.id !== '' && !ids.has(entry.id) ? entry.id : newId();
    ids.add(id);
    presets.push({ id, name, power });
    if (reset.length > 0) warnings.push(`Preset "${name}": invalid ${reset.join(', ')} reset to default.`);
  }
  const over = Math.max(0, raw.presets.length - MAX_PRESETS);
  return presets.length > 0 ? { ok: true, presets, over, warnings } : { ok: false, error: 'it has no presets' };
}
