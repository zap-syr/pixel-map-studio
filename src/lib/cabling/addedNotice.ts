// What the notice of "Add to current" says about controller and supply, which all screens share: whose are in use
// now, where the two projects differ. Pure.
import type { CablingSetup, ScreenCabling } from '../../types/cabling';
import { formatCount } from '../names';
import { formatDecimal } from '../projectionLayout';
import { getDevice } from './controllers';

export interface AddedCabling {
  /** The project got the controller and supply of the file; else it kept its own. */
  taken: boolean;
  own: CablingSetup;
  file: CablingSetup;
}

type Setup = Pick<CablingSetup, 'controller' | 'supply'>;

/** One thing the two can differ in: what is compared, and how its value is said. */
interface Part {
  of: 'controller' | 'supply';
  key: (setup: Setup) => unknown;
  text: (setup: Setup, isFile: boolean) => string;
}

function modelName({ controller }: Setup): string {
  if (controller.family === null) return 'no controller';
  return getDevice(controller)?.name ?? 'custom controller';
}

const controller = (key: Part['key'], text: Part['text']): Part => ({ of: 'controller', key, text });
const supply = (key: Part['key'], text: Part['text']): Part => ({ of: 'supply', key, text });

const PARTS: Part[] = [
  controller((s) => `${s.controller.family} ${getDevice(s.controller)?.id}`, modelName),
  controller((s) => s.controller.backup, (s) => (s.controller.backup ? 'backup ports' : 'no backup ports')),
  controller((s) => s.controller.frameRate, (s) => `${formatDecimal(s.controller.frameRate)} Hz`),
  controller((s) => s.controller.bitDepth, (s) => `${s.controller.bitDepth} bit`),
  controller((s) => s.controller.lowLatency, (s) => (s.controller.lowLatency ? 'low latency' : 'no low latency')),
  // The own figures of ports have no short name
  controller(
    ({ controller: c }) => JSON.stringify([c.portPx, c.family === 'custom' ? c.custom : null]),
    (_, isFile) => (isFile ? 'other port limits' : 'these port limits'),
  ),
  controller((s) => s.controller.units, (s) => formatCount(s.controller.units, 'controller')),
  supply((s) => s.supply.voltage, (s) => `${formatDecimal(s.supply.voltage)} V`),
  supply((s) => s.supply.phases, (s) => (s.supply.phases === 3 ? 'three phases' : 'single phase')),
  supply((s) => s.supply.breakerA, (s) => `${formatDecimal(s.supply.breakerA)} A breaker`),
  supply((s) => s.supply.cableA, (s) => `${formatDecimal(s.supply.cableA)} A cable limit`),
  supply((s) => s.supply.loadPercent, (s) => `load up to ${formatDecimal(s.supply.loadPercent)}%`),
];

/** A file name that would fill the notice keeps its start and its end. */
export const cutFileName = (name: string): string =>
  name.length > 40 ? `${name.slice(0, 22)}...${name.slice(-15)}` : name;

/** '' when controller and supply of the two are the same. */
export function describeAddedCabling({ taken, own, file }: AddedCabling, fileName: string): string {
  const differing = PARTS.filter((part) => part.key(own) !== part.key(file));
  if (differing.length === 0) return '';
  const say = (setup: Setup, isFile: boolean) => differing.map((part) => part.text(setup, isFile)).join(', ');
  const name = cutFileName(fileName);
  if (taken) return `Controller and supply taken from ${name}: ${say(file, true)}.`;
  const kept = `Kept: ${say(own, false)}. ${name} had ${say(file, true)}.`;
  const lost = describeReassigned(file, differing);
  return lost ? `${kept} ${lost}` : kept;
}

/**
 * The added plans lose their ports and phases where they are kept out of the file's controller and supply, and
 * automatic ones are planned anew with the values of the project.
 */
function describeReassigned(file: CablingSetup, differing: readonly Part[]): string {
  const screens: ScreenCabling[] = Object.values(file.screens);
  const differs = (of: Part['of']) => differing.some((part) => part.of === of);
  const ports =
    screens.some((s) => s.data?.chains.some((chain) => chain.port !== null)) ||
    (differs('controller') && screens.some((s) => s.data));
  const circuits = differs('supply') && screens.some((s) => s.power);
  const phases = screens.some((s) => s.power?.chains.some((chain) => chain.phase !== null));
  const power = circuits ? 'circuits' : phases ? 'phases' : null;
  if (!ports && !power) return '';
  const what = ports && power ? `Ports and ${power}` : ports ? 'Ports' : circuits ? 'Circuits' : 'Phases';
  return `${what} of the added plans were assigned again.`;
}
