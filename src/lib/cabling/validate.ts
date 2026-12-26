// Checks of stored values, for reading a project file and a preset file. Pure.
import type { PanelKey, PanelPower, PortRef } from '../../types/cabling';
import { readNumber, readString, type Json } from '../fileFields';
import { createPanelPower } from './defaults';

/** Far above any show; a number from a damaged file must not make the app count up to it. */
export const MAX_UNITS = 100;
export const MAX_PORTS = 1000;

/** A unit, port, circuit or start unit: a whole number from 1. */
export function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

/** The phase of a circuit chosen by hand. */
export function isPhase(value: unknown): value is 0 | 1 | 2 {
  return value === 0 || value === 1 || value === 2;
}

export function isPortRef(value: unknown): value is PortRef {
  if (typeof value !== 'object' || value === null) return false;
  const { unit, port } = value as Record<string, unknown>;
  return isCount(unit) && unit <= MAX_UNITS && isCount(port) && port <= MAX_PORTS;
}

/** A key exactly as `panelKey` writes it: "01,2" and "1.5,2" are not keys, they would not match any panel. */
export function isPanelKey(value: unknown): value is PanelKey {
  return typeof value === 'string' && /^[1-9]\d*,[1-9]\d*$/.test(value);
}

/**
 * A field that may be missing (the fallback, silently) or wrong (the fallback, listed in `reset`). `null` is a
 * value of its own where the fallback is null.
 */
export function readField<T>(
  raw: Json,
  key: string,
  read: (value: unknown) => T | null,
  fallback: T,
  reset: string[],
  name = key,
): T {
  const value = raw[key];
  if (value === undefined || (value === null && fallback === null)) return fallback;
  const result = read(value);
  if (result === null) reset.push(name);
  return result ?? fallback;
}

export const readRange =
  (min: number, max: number, integer = false) =>
  (value: unknown) =>
    readNumber(value, min, max, integer);

const above0 = (max: number) => (value: unknown) =>
  typeof value === 'number' && value > 0 ? readNumber(value, 0, max, false) : null;

/** Power data of one panel, of a screen or of a preset. */
export function readPanelPower(raw: Json, reset: string[]): PanelPower {
  const base = createPanelPower();
  const num = <T extends number | null>(key: keyof PanelPower & string, read: (value: unknown) => number | null, fallback: T) =>
    readField<number | null>(raw, key, read, fallback, reset) as T | number;
  // A count of the maker is never rounded: 7.5 panels per circuit must not become 8
  const count = (value: unknown) => (Number.isInteger(value) ? readRange(1, 10_000, true)(value) : null);
  return {
    preset: readString(raw.preset, base.preset),
    maxW: num('maxW', above0(100_000), base.maxW),
    avgW: num('avgW', readRange(0, 100_000), base.avgW),
    weightKg: num('weightKg', readRange(0, 10_000), base.weightKg),
    connectorA: readField(raw, 'connectorA', above0(1000), base.connectorA, reset),
    powerFactor: readField(raw, 'powerFactor', above0(1), base.powerFactor, reset),
    makerChain230: num('makerChain230', count, base.makerChain230),
    makerChain120: num('makerChain120', count, base.makerChain120),
    source: readString(raw.source, base.source),
  };
}
