// Controller models and what one port and one unit carry. Sources and marks: design/cabling-controllers.md
// of the notes repository. "Verified" there means read in a manufacturer document.
import type { BitDepth, ControllerFamily, ControllerSetup, PortRef } from '../../types/cabling';
import type { Unverified } from './unverified';

/**
 * Which port backs up which:
 * - half: port 1 with the first port of the second half
 * - adjacent: 1+2, 3+4 (Brompton, verified)
 * - trunks: port n of trunk A with port n of trunk B, ten ports a trunk (Brompton SX40)
 */
export type BackupPairing = 'half' | 'adjacent' | 'trunks';

export interface ControllerDevice {
  id: string;
  family: ControllerFamily;
  name: string;
  ports: number;           // 1G output ports
  totalPx: number | null;  // Pixels of one unit, not scaled with the frame rate (not stated by any source)
  pairing: BackupPairing;
  unverified?: readonly Extract<Unverified, 'port-figure' | 'unit-total-approx'>[];
}

/**
 * Ports and totals are verified unless marked. The "half" pairing of the NovaStar devices is NOT verified:
 * the sources only say that backup between ports exists (the mockup shows B11 to B19 on the MX40 Pro).
 */
export const CONTROLLER_DEVICES: readonly ControllerDevice[] = [
  { id: 'mx40-pro', family: 'novastar-mx', name: 'MX40 Pro', ports: 20, totalPx: 9_000_000, pairing: 'half' },
  { id: 'mx2000-pro', family: 'novastar-mx', name: 'MX2000 Pro', ports: 40, totalPx: 35_380_000, pairing: 'half' },
  { id: 'mctrl4k', family: 'novastar-legacy', name: 'MCTRL4K', ports: 16, totalPx: 8_800_000, pairing: 'half' },
  {
    id: 'vx600', family: 'novastar-legacy', name: 'VX600', ports: 6, totalPx: 3_900_000, pairing: 'half',
    unverified: ['port-figure'],
  },
  {
    id: 'vx1000', family: 'novastar-legacy', name: 'VX1000', ports: 10, totalPx: 6_500_000, pairing: 'half',
    unverified: ['port-figure'],
  },
  { id: 's8', family: 'brompton', name: 'S8', ports: 8, totalPx: 4_500_000, pairing: 'adjacent' },
  // The manual says "about 2M" for S4 and M2
  {
    id: 's4', family: 'brompton', name: 'S4', ports: 4, totalPx: 2_000_000, pairing: 'adjacent',
    unverified: ['unit-total-approx'],
  },
  {
    id: 'm2', family: 'brompton', name: 'M2', ports: 4, totalPx: 2_000_000, pairing: 'adjacent',
    unverified: ['unit-total-approx'],
  },
  { id: 't1', family: 'brompton', name: 'T1', ports: 1, totalPx: 500_000, pairing: 'adjacent' },
  // With four XD distribution boxes
  { id: 'sx40', family: 'brompton', name: 'SX40', ports: 40, totalPx: 9_000_000, pairing: 'trunks' },
];

export interface ControllerFamilyInfo {
  id: ControllerFamily;
  label: string;          // In the model list
  vendor: string;         // Before the device name in print
  defaultDevice: string | null;
}

export const CONTROLLER_FAMILIES: readonly ControllerFamilyInfo[] = [
  { id: 'novastar-legacy', label: 'NovaStar MCTRL, older VX', vendor: 'NovaStar', defaultDevice: 'mctrl4k' },
  { id: 'novastar-mx', label: 'NovaStar MX (COEX)', vendor: 'NovaStar', defaultDevice: 'mx40-pro' },
  { id: 'brompton', label: 'Brompton Tessera', vendor: 'Brompton', defaultDevice: 's8' },
  { id: 'custom', label: 'Custom', vendor: '', defaultDevice: null },
];

/** The model list: the devices under their families. Custom has no device. */
export function getDeviceGroups(): { family: ControllerFamilyInfo; devices: ControllerDevice[] }[] {
  return CONTROLLER_FAMILIES.map((family) => ({
    family,
    devices: CONTROLLER_DEVICES.filter((device) => device.family === family.id),
  }));
}

export function getDevice(setup: Pick<ControllerSetup, 'family' | 'device'>): ControllerDevice | null {
  const family = CONTROLLER_FAMILIES.find((f) => f.id === setup.family);
  if (!family) return null;
  const devices = CONTROLLER_DEVICES.filter((d) => d.family === family.id);
  return devices.find((d) => d.id === setup.device) ?? devices.find((d) => d.id === family.defaultDevice) ?? null;
}

/** Chooses another model. The user's own limit of a port belonged to the former one, so it is dropped. */
export function setControllerModel(
  setup: ControllerSetup,
  family: ControllerFamily | null,
  device: string | null = null,
): ControllerSetup {
  const same = family === setup.family && getDevice({ family, device })?.id === getDevice(setup)?.id;
  return { ...setup, family, device, portPx: same ? setup.portPx : null };
}

export interface SignalSettings {
  frameRate: number;
  bitDepth: BitDepth;
  lowLatency: boolean;
}

/** Preset pixels of one port; null for custom, which has no preset. */
export function getFamilyPortPx(family: ControllerFamily, signal: SignalSettings): number | null {
  const { frameRate, bitDepth, lowLatency } = signal;
  if (!(frameRate > 0)) return null;
  switch (family) {
    case 'novastar-mx': {
      // 1G link x 0.95 / (fps x bits factor), verified against the maker's table. 10 bit depends on the
      // receiving card (factor 32 on A10s/A8s Pro, 48 on others): the lower capacity is taken. Low latency
      // costs no capacity (verified).
      const factor = bitDepth === 8 ? 24 : 48;
      return Math.round(950_000_000 / (frameRate * factor));
    }
    case 'novastar-legacy': {
      // 650,000 (8 bit) and 320,000 (10/12 bit) are verified; that they are 60 Hz figures is NOT. Above
      // 60 Hz they are scaled down, below never up: no source says a port carries more there. The effect of
      // low latency is unknown and not modeled.
      const at60 = bitDepth === 8 ? 650_000 : 320_000;
      return Math.round((at60 * 60) / Math.max(60, frameRate));
    }
    case 'brompton': {
      // Verified. Ultra low latency halves the capacity (R2 receiver cards are an exception, not modeled)
      const depth = bitDepth === 8 ? 1 : bitDepth === 10 ? 0.8 : 2 / 3;
      return Math.round((31_500_000 / frameRate) * depth * (lowLatency ? 0.5 : 1));
    }
    case 'custom':
      return null;
  }
}

export interface PortSlot {
  port: number;          // Main port
  backup: number | null;
}

export interface PortCapacity {
  portPx: number;
  ownLimit: boolean;        // `portPx` is the user's own figure, not the preset
  maxPanels: number | null; // Panels of one chain, where the maker limits them
  minWidthPx: number;       // A narrower chain is counted as this wide, 0 for no such rule
  totalPx: number | null;   // Pixels of one unit
  slots: PortSlot[];        // Usable ports (pairs with backup) of one unit, in order
  countsRectangle: boolean;
  unverified: Unverified[];
}

export type CapacityProblem = 'no-controller' | 'no-port-limit' | 'no-ports';

export type CapacityResult =
  | { capacity: PortCapacity; problem: null }
  | { capacity: null; problem: CapacityProblem };

export function getPortSlots(ports: number, pairing: BackupPairing, backup: boolean): PortSlot[] {
  const all = Array.from({ length: Math.max(0, Math.floor(ports)) }, (_, i) => i + 1);
  if (!backup) return all.map((port) => ({ port, backup: null }));
  // Distance from a main port to its backup port
  const step = pairing === 'adjacent' ? 1 : pairing === 'trunks' ? 10 : Math.floor(all.length / 2);
  if (step < 1) return [];
  const isMain = (port: number) => (port - 1) % (2 * step) < step;
  return all.filter((port) => isMain(port) && port + step <= all.length).map((port) => ({ port, backup: port + step }));
}

/** Why a chain cannot be plugged where its plan says. */
export type PortProblem = 'no-unit' | 'backup' | 'out-of-range' | 'taken';

export function getPortProblem(
  port: PortRef,
  slots: readonly PortSlot[],
  units: number,
  taken: boolean,
): PortProblem | null {
  if (!(port.unit >= 1 && port.unit <= units)) return 'no-unit';
  if (slots.some((slot) => slot.backup === port.port)) return 'backup';
  if (!slots.some((slot) => slot.port === port.port)) return 'out-of-range';
  return taken ? 'taken' : null;
}

function listUnverified(setup: ControllerSetup, device: ControllerDevice | null): Unverified[] {
  const { family, frameRate, bitDepth, lowLatency, backup, portPx } = setup;
  const found: Unverified[] = [];
  // The pairing of Brompton is documented; "half" is assumed for NovaStar and for a custom controller
  if (backup && (device?.pairing ?? 'half') === 'half') found.push('backup-pairing');
  if (family === 'novastar-legacy') {
    found.push('legacy-rectangle');
    if (portPx === null && frameRate !== 60) found.push('legacy-frame-rate');
    if (lowLatency) found.push('legacy-low-latency');
  }
  for (const flag of device?.unverified ?? []) {
    if (flag !== 'port-figure' || portPx === null) found.push(flag);
  }
  if (device && (frameRate !== 60 || bitDepth !== 8)) found.push('unit-total-signal');
  return found;
}

export function getCapacity(setup: ControllerSetup): CapacityResult {
  const { family } = setup;
  if (!family) return { capacity: null, problem: 'no-controller' };
  const device = getDevice(setup);
  const portPx = setup.portPx ?? getFamilyPortPx(family, setup);
  if (portPx === null || !(portPx > 0)) return { capacity: null, problem: 'no-port-limit' };

  const ports = device ? device.ports : setup.custom.ports;
  const slots = getPortSlots(ports, device?.pairing ?? 'half', setup.backup);
  if (slots.length === 0) return { capacity: null, problem: 'no-ports' };

  return {
    problem: null,
    capacity: {
      portPx,
      ownLimit: setup.portPx !== null,
      // Brompton, verified: at most 500 fixtures on a port and 50 in a redundant loop
      maxPanels: family === 'brompton' ? (setup.backup ? 50 : 500) : null,
      // COEX charges a loaded area narrower than 128 px (verified); how much exactly is not readable in the
      // document, so the area is counted as 128 px wide, which errs on the safe side
      minWidthPx: family === 'novastar-mx' ? 128 : 0,
      totalPx: device ? device.totalPx : setup.custom.totalPx,
      slots,
      // The rectangle rule of the older NovaStar generation rests on secondary sources
      countsRectangle: family === 'custom' ? setup.custom.countsRectangle : family === 'novastar-legacy',
      unverified: listUnverified(setup, device),
    },
  };
}
