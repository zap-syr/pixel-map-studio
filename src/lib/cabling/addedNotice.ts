// What the notice of "Add to current" says about the cabling: whose controller and supply, which all screens
// share, are in use now where the two projects differ, and what the added plans lose. Pure.
import type { CablingSetup } from '../../types/cabling';
import { formatCount } from '../names';
import { formatDecimal } from '../projectionLayout';
import { getDevice } from './controllers';
import { holdsNoCabling } from './newProject';

export interface AddedCabling {
  /** The project got the controller and supply of the file; else it kept its own. */
  taken: boolean;
  /** The added plans do not keep the ports and phases of the file. */
  reassigned: boolean;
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

/** '' when there is nothing to say, also for a file that has no cabling at all. */
export function describeAddedCabling({ taken, reassigned, own, file }: AddedCabling, fileName: string): string {
  if (holdsNoCabling(file)) return '';
  const differing = PARTS.filter((part) => part.key(own) !== part.key(file));
  const lost = reassigned ? describeReassigned(own, file, differing) : '';
  if (differing.length === 0) return lost;
  const say = (setup: Setup, isFile: boolean) => differing.map((part) => part.text(setup, isFile)).join(', ');
  const name = cutFileName(fileName);
  if (taken) return `Controller and supply taken from ${name}: ${say(file, true)}.`;
  const kept = `Kept: ${say(own, false)}. ${name} had ${say(file, true)}.`;
  return lost ? `${kept} ${lost}` : kept;
}

/**
 * What of the added plans is assigned again: ports and phases chosen by hand, and those of automatic plans where
 * other values or the plans of the project move them.
 */
function describeReassigned(own: CablingSetup, file: CablingSetup, differing: readonly Part[]): string {
  const added = Object.values(file.screens);
  const differs = (of: Part['of']) => differing.some((part) => part.of === of);
  const planned = (mode: 'data' | 'power') => Object.values(own.screens).some((s) => s[mode]);
  const ports =
    added.some((s) => s.data?.chains.some((chain) => chain.port !== null)) ||
    (added.some((s) => s.data) && (differs('controller') || planned('data')));
  const powered = added.some((s) => s.power);
  const phases = added.some((s) => s.power?.chains.some((chain) => chain.phase !== null));
  const power =
    powered && differs('supply') ? 'circuits' : phases ? 'phases' : powered && planned('power') ? 'circuits' : null;
  const what = [ports && 'ports', power].filter(Boolean).join(' and ');
  return what ? `${what.charAt(0).toUpperCase()}${what.slice(1)} of the added plans were assigned again.` : '';
}
