// Checks of single stored values, for reading a project file. Pure.
import type { PanelKey, PortRef } from '../../types/cabling';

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
  return isCount(unit) && isCount(port);
}

/** A key exactly as `panelKey` writes it: "01,2" and "1.5,2" are not keys, they would not match any panel. */
export function isPanelKey(value: unknown): value is PanelKey {
  return typeof value === 'string' && /^[1-9]\d*,[1-9]\d*$/.test(value);
}
