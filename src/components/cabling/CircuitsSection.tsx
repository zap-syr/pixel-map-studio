import { Check, MoreHorizontal } from 'lucide-react';
import { MAX_IMBALANCE, isImbalanced } from '../../lib/cabling/checks';
import { getChainColor } from '../../lib/cabling/colors';
import { MAX_CIRCUIT_VOLTAGE, getMakerFigure, getPhaseNames, type PhaseLoads } from '../../lib/cabling/power';
import {
  formatCalculatedNote, formatImbalance, formatInt, formatLimit, formatUnverified, formatUseMaker,
} from '../../lib/cabling/text';
import { setPicked } from '../../lib/cabling/ui';
import { joinList } from '../../lib/names';
import Menu, { type MenuEntry } from '../ui/Menu';
import Switch from '../ui/Switch';
import AutoRouteButton from './AutoRouteButton';
import CablingSection from './CablingSection';
import { getScreenView } from './getScreenView';
import Messages from './Messages';
import type { CablingViewProps } from './types';

// Wide enough for a phase between two lines, "L1-L2"
const THREE = 'grid grid-cols-[10px_50px_40px_1fr_36px_42px_40px_24px] items-center';
const ONE = 'grid grid-cols-[10px_50px_40px_1fr_36px_42px_24px] items-center';
const LEVEL_TEXT = { ok: '', near: 'text-warning', over: 'text-danger' } as const;

/** The three phases as boxes; the highest one is marked when they are far apart. */
function PhaseBoxes({ loads, names, marked }: { loads: PhaseLoads; names: readonly string[]; marked: boolean }) {
  const highest = Math.max(...loads.amps);
  return (
    <div className="grid grid-cols-3 gap-2">
      {loads.amps.map((amps, i) => (
        <p
          key={i}
          className={`rounded-control-sm border bg-field py-1 text-center text-caption tabular ${
            marked && amps === highest ? 'border-warning text-warning' : 'border-transparent text-fg'
          }`}
        >
          {names[i]} {amps.toFixed(1)} A
        </p>
      ))}
    </div>
  );
}

/** The circuits of the screen, their loads and phases, and the phase loads of the project. */
export default function CircuitsSection(props: CablingViewProps) {
  const { cabling, dispatch, ui, onUiChange } = props;
  const { screen, own, powerResult, power, messages, picked } = getScreenView(props);
  const { supply } = cabling;
  const { limit, chains, routed, edited, phases } = powerResult;
  const three = supply.phases === 3;
  const columns = three ? THREE : ONE;
  const names = getPhaseNames(supply);
  const panel = own.panelPower;
  const maker = getMakerFigure(panel, supply.voltage);
  const project = power.project;
  const missing = project.missing.map((s) => s.name);

  const pick = (chain: number) =>
    onUiChange((current) => setPicked(current, screen.id, picked === chain ? null : chain));

  const rowMenu = (chain: number): MenuEntry[] => [
    ...(three
      ? ([0, 1, 2] as const).map((phase): MenuEntry => ({
          type: 'item',
          id: `phase-${phase}`,
          label: `Phase ${names[phase]}`,
          kind: 'radio',
          checked: chains[chain]!.phase === phase,
          icon: chains[chain]!.phase === phase ? <Check size={16} aria-hidden /> : undefined,
          onSelect: () => dispatch({ type: 'cabling/phase', id: screen.id, index: chain, phase }),
        }))
      : []),
    {
      type: 'item',
      id: 'delete',
      label: 'Delete circuit',
      danger: true,
      onSelect: () => {
        dispatch({ type: 'cabling/deleteChain', mode: 'power', id: screen.id, index: chain });
        onUiChange((current) => setPicked(current, screen.id, null));
      },
    },
  ];

  return (
    <CablingSection
      id="circuits"
      title="Circuits"
      note={routed ? (edited ? 'edited by hand' : 'automatic') : undefined}
      actions={
        // Open, Routing has this button; its place is kept, so that nothing in the header moves
        <div className={ui.collapsed.routing ? 'flex' : 'invisible flex'}>
          <AutoRouteButton
            screenName={screen.screenName}
            edited={edited}
            onRoute={() => dispatch({ type: 'cabling/autoRoute', mode: 'power', id: screen.id })}
          />
        </div>
      }
      ui={ui}
      onUiChange={onUiChange}
    >
      {!limit ? (
        <p className="text-caption text-fg-subtle">
          {powerResult.problem === 'voltage'
            ? `No result at ${supply.voltage} V, a circuit has at most ${MAX_CIRCUIT_VOLTAGE} V.`
            : 'No result without the maximum power.'}
        </p>
      ) : (
        <p className="text-caption text-fg-muted">{formatLimit(limit, supply)}</p>
      )}
      {limit && limit.by === 'maker' && panel.maxW !== null && (
        <p className="text-caption text-fg-subtle">{formatCalculatedNote(panel.maxW, limit)}</p>
      )}
      {limit && maker !== null && (limit.by === 'maker' || own.useMakerFigure) && (
        <Switch
          checked={own.useMakerFigure}
          onChange={(on) => dispatch({ type: 'cabling/makerFigure', id: screen.id, on })}
        >
          {formatUseMaker(maker)}
        </Switch>
      )}
      <Messages messages={messages} />

      {limit && !routed && <p className="text-caption text-fg-subtle">Not routed yet.</p>}
      {chains.length > 0 && (
        <div className="flex flex-col">
          <div aria-hidden className={`${columns} h-[18px] text-caption text-fg-muted`}>
            <span />
            <span className="pl-1.5">Circuit</span>
            <span className="text-right">Panels</span>
            <span className="text-right">W max</span>
            <span className="text-right">A</span>
            <span className="text-right">Load</span>
            {three && <span className="text-right">Phase</span>}
            <span />
          </div>
          {chains.map(({ circuit, panels, phase, load }, i) => {
            const active = picked === i;
            const level = load?.level ?? 'ok';
            return (
              <div
                key={i}
                onClick={() => pick(i)}
                className={`${columns} h-[22px] cursor-pointer rounded-control-sm text-caption tabular ${
                  active ? 'bg-selected' : 'hover:bg-hover'
                } ${level === 'over' ? 'text-danger' : 'text-fg'}`}
              >
                <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: getChainColor(circuit - 1) }} />
                <button
                  type="button"
                  data-chain-row
                  aria-pressed={active}
                  className="cursor-pointer pl-1.5 text-left"
                  onClick={(e) => {
                    e.stopPropagation();
                    pick(i);
                  }}
                >
                  C{circuit}
                </button>
                <span className="text-right">{panels.length}</span>
                <span className="text-right">{load ? formatInt(load.watts) : '-'}</span>
                <span className="text-right">{load ? load.amps.toFixed(1) : '-'}</span>
                <span className={`text-right ${LEVEL_TEXT[level]}`}>
                  {!load ? '-' : load.reason === 'maker' ? `${load.panels}/${load.maxPanels}` : `${load.percent}%`}
                </span>
                {three && <span className="text-right">{phase === null ? '-' : names[phase]}</span>}
                <span className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                  <Menu
                    label={`Actions for C${circuit}`}
                    items={rowMenu(i)}
                    renderTrigger={(trigger) => (
                      <button
                        {...trigger}
                        type="button"
                        aria-label={`Actions for C${circuit}`}
                        className="flex h-5 w-6 cursor-pointer items-center justify-center rounded-control-sm text-fg-muted hover:bg-hover"
                      >
                        <MoreHorizontal size={14} aria-hidden />
                      </button>
                    )}
                  />
                </span>
              </div>
            );
          })}
        </div>
      )}

      {three && phases && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-2">
          <p className="flex justify-between text-caption">
            <span className="font-medium text-fg">Phase load, {screen.screenName}</span>
          </p>
          <PhaseBoxes loads={phases} names={names} marked={false} />
          <p className="text-caption text-fg-subtle">
            After a hand edit the phases of this screen stay as they are until Auto route.
          </p>
        </div>
      )}
      {three && project.phases && (
        <div className="flex flex-col gap-1.5">
          <p className="flex justify-between gap-2 text-caption">
            <span className="font-medium text-fg">Phase load, project</span>
            <span
              className={`tabular ${
                power.projectFindings.length > 0 ? 'text-warning' : 'text-fg-muted'
              }`}
            >
              {formatImbalance(project.phases.imbalance, MAX_IMBALANCE)}
            </span>
          </p>
          <PhaseBoxes
            loads={project.phases}
            names={names}
            marked={power.projectFindings.length > 0 && isImbalanced(project.phases.imbalance)}
          />
        </div>
      )}
      {missing.length > 0 && project.phases && (
        <p className="text-caption text-warning">
          Not all panels of {joinList(missing)} are counted.
        </p>
      )}
      {limit &&
        formatUnverified(limit.unverified).map((text) => (
          <p key={text} className="text-caption text-fg-subtle">
            {text}
          </p>
        ))}
    </CablingSection>
  );
}
