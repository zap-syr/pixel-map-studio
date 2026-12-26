// The controller and supply choices that the sidebar of Cabling and the settings share.
import { getDeviceGroups, type ControllerDevice, type ControllerFamilyInfo } from '../../lib/cabling/controllers';
import type { ControllerFamily } from '../../types/cabling';
import type { SelectOption } from '../ui/Select';

export const PHASE_CHOICES = [
  { value: '1', label: 'Single' },
  { value: '3', label: 'Three' },
];

/** The mains voltages to choose from, with the value in use where it is none of them. */
export const voltageOptions = (current: number) =>
  [...new Set([100, 110, 115, 120, 127, 200, 208, 220, 230, 240, current])]
    .sort((a, b) => a - b)
    .map((v) => ({ value: String(v), label: `${v} V` }));

/** What the number fields of the supply are and take. */
export const SUPPLY_NUMBERS = {
  breakerA: { label: 'Breaker', suffix: 'A', integer: false, max: 10_000 },
  cableA: { label: 'Cable limit', suffix: 'A', integer: false, max: 10_000 },
  loadPercent: { label: 'Load up to', suffix: '%', max: 100 },
};

/** The same for the power data of a panel. */
export const PANEL_NUMBERS = {
  maxW: { label: 'Max power', suffix: 'W', integer: false, min: 0.1, max: 100_000 },
  avgW: { label: 'Average (optional)', suffix: 'W', integer: false, min: 0, max: 100_000 },
  weightKg: { label: 'Weight (optional)', suffix: 'kg', integer: false, min: 0, max: 10_000 },
  makerChain230: { label: 'At 230 V', max: 10_000 },
  makerChain120: { label: 'At 120 V', max: 10_000 },
  powerFactor: { label: 'Power factor', integer: false, min: 0.1, max: 1, step: 0.01, digits: 2 },
};

const CUSTOM_MODEL = 'custom|';

/** The value of a model in the list; '' while none is chosen. */
export const modelValue = (family: ControllerFamily | null, deviceId: string | undefined): string =>
  family === 'custom' ? CUSTOM_MODEL : family ? `${family}|${deviceId ?? ''}` : '';

export function readModelValue(value: string): { family: ControllerFamily; device: string | null } {
  const [family, id] = value.split('|') as [ControllerFamily, string];
  return { family, device: id || null };
}

/** The devices under their families; `detail` is what is said beside a device. */
export const modelOptions = (
  detail: (device: ControllerDevice, family: ControllerFamilyInfo) => string | undefined = () => undefined,
): SelectOption[] =>
  getDeviceGroups().flatMap(({ family, devices }): SelectOption[] =>
    devices.length === 0
      ? [{ value: CUSTOM_MODEL, label: family.label, secondary: 'own figures', group: '' }]
      : devices.map((d) => ({
          value: modelValue(family.id, d.id),
          label: d.name,
          // The closed field has no header over it, so it names the maker
          triggerLabel: `${family.vendor} ${d.name}`,
          group: family.label,
          secondary: detail(d, family),
        })),
  );
