/**
 * Meters and kilograms or feet and pounds: how lengths and weights are shown, typed and printed (pure). Projects
 * hold meters, millimeters and kilograms; only text is converted and rounded.
 */
import { formatDecimal, formatInt } from './names';
import { parseNumberText } from './numberInput';

export type Units = 'metric' | 'imperial';
export const DEFAULT_UNITS: Units = 'metric';

export const M_PER_INCH = 0.0254;
export const M_PER_FOOT = 12 * M_PER_INCH;
export const KG_PER_LB = 0.45359237;

/** Whole inches: two lengths with the same number read the same in feet. */
export const toInches = (meters: number): number => Math.round(meters / M_PER_INCH);

/** Free of the last bits a conversion leaves behind: 30 ft is 9.144 m, not 9.144000000000002. */
export const trimConversion = (value: number): number => Math.round(value * 1e7) / 1e7;

/** `26' 3"`, `30'`, `9"`, `0` and `-3' 3"`: feet and inches to the nearest inch. */
export function formatFeet(meters: number): string {
  const total = Math.abs(toInches(meters));
  if (total === 0) return '0';
  const feet = Math.floor(total / 12);
  const inches = total % 12;
  const text = [feet ? `${feet}'` : '', inches ? `${inches}"` : ''].filter(Boolean).join(' ');
  return meters < 0 ? `-${text}` : text;
}

/** `32ft10in`: a file name cannot hold the marks. */
export const formatFeetForFileName = (meters: number): string =>
  formatFeet(meters).replace(/'/g, 'ft').replace(/"/g, 'in').replace(/ /g, '');

/** `9.6 m` or `31' 6"`. `metric` writes the number of meters the way the place does. */
export function formatLength(meters: number, units: Units, metric: (value: number) => string = formatDecimal): string {
  return units === 'metric' ? `${metric(meters)} m` : formatFeet(meters);
}

/** `10 x 4 m` or `32' 10" x 13' 1"`. */
export function formatSize(
  width: number,
  height: number,
  units: Units,
  metric: (value: number) => string = formatDecimal,
): string {
  return units === 'metric'
    ? `${metric(width)} x ${metric(height)} m`
    : `${formatFeet(width)} x ${formatFeet(height)}`;
}

/** The weight of one thing: `8.1 kg` or `17.9 lb`. */
export function formatWeight(kg: number, units: Units): string {
  return units === 'metric' ? `${formatDecimal(kg)} kg` : `${+(kg / KG_PER_LB).toFixed(1)} lb`;
}

/** The weight of many, in whole units: `680 kg` or `1,500 lb`. */
export function formatTotalWeight(kg: number, units: Units): string {
  return units === 'metric' ? `${formatInt(kg)} kg` : `${formatInt(kg / KG_PER_LB)} lb`;
}

/** Keyboards put these in for the ASCII marks by themselves. */
const asciiMarks = (text: string): string =>
  text.replace(/[\u2018\u2019\u02bc\u2032]/g, "'").replace(/[\u201c\u201d\u2033]/g, '"').replace(/''/g, '"');

const NUMBER = String.raw`(\d+(?:[.,]\d*)?|[.,]\d+)`;
const INCH = String.raw`(?:"|in|inch|inches)`;
const FEET_TEXT = new RegExp(String.raw`^([+-])?\s*${NUMBER}\s*(?:'|ft|feet|foot)\s*(?:${NUMBER}\s*${INCH}?)?$`);
const INCH_TEXT = new RegExp(String.raw`^([+-])?\s*${NUMBER}\s*${INCH}$`);
const METRIC_TEXT = new RegExp(String.raw`^([+-])?\s*${NUMBER}\s*(m|cm|mm)$`);
/** Meters in one of each metric mark. */
const METRIC_M: Record<string, number> = { m: 1, cm: 0.01, mm: 0.001 };
const BARE_TEXT = new RegExp(String.raw`^([+-])?\s*${NUMBER}$`);
/** `26 3`: feet and inches without their marks. A group of a thousand (`1 000`) is not one. */
const SPACED_TEXT = /^(\d+)\s+(\d|1[01])$/;
/** `12'000`: an apostrophe before three digits separates thousands, no inch part is written like that. */
const THOUSANDS_APOSTROPHE = /(\d)'(?=\d{3})/g;

/** Whether a text says its own unit, so that it is not just a number. */
export const hasLengthMark = (text: string): boolean =>
  /['"]|\d\s*(?:ft|feet|foot|in|inch|inches|m|cm|mm)$/i.test(asciiMarks(text).trim());

export type LengthText = { kind: 'ok'; meters: number } | { kind: 'error'; message: string };

/**
 * The length a typed text means: `26' 3"`, `26ft 3in`, `26.25'`, `315"`, `8 m`, `800 cm`, `8000 mm` or a bare number
 * in the unit of the setting. A decimal comma works like a point; group separators are refused.
 */
export function parseLength(text: string, units: Units): LengthText {
  const clean = asciiMarks(text).trim().toLowerCase();
  if (clean === '') return { kind: 'error', message: 'Required' };
  const spaced = SPACED_TEXT.exec(clean);
  if (spaced) return { kind: 'error', message: `Use ${spaced[1]}' ${spaced[2]}"` };
  const joined = clean.replace(THOUSANDS_APOSTROPHE, '$1');
  if (joined !== clean) {
    // In feet the number gets its mark, unless it has a unit already
    const mark = units === 'imperial' && !/['"a-z]$/.test(joined) ? "'" : '';
    return { kind: 'error', message: `Use ${joined}${mark}` };
  }

  const feet = FEET_TEXT.exec(clean);
  const inch = INCH_TEXT.exec(clean);
  const metric = METRIC_TEXT.exec(clean);
  const bare = BARE_TEXT.exec(clean);
  const match = feet ?? inch ?? metric ?? bare;
  const notALength: LengthText = { kind: 'error', message: 'Not a length' };
  if (!match) return notALength;

  const first = parseNumberText(match[2]!);
  const second = feet?.[3] === undefined ? 0 : parseNumberText(feet[3]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return notALength;
  let meters: number;
  if (feet) {
    if (second >= 12) {
      return { kind: 'error', message: `Use ${formatFeet(first * M_PER_FOOT + second * M_PER_INCH)}` };
    }
    meters = first * M_PER_FOOT + second * M_PER_INCH;
  } else if (inch) meters = first * M_PER_INCH;
  else if (metric) meters = first * METRIC_M[metric[3]!]!;
  else meters = units === 'imperial' ? first * M_PER_FOOT : first;
  return { kind: 'ok', meters: trimConversion(match[1] === '-' ? -meters : meters) };
}
