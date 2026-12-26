import { Fragment, useState, type DragEvent } from 'react';
import { ChevronDown, MoreHorizontal, Plus, TriangleAlert } from 'lucide-react';
import { getChainColor } from '../../lib/cabling/colors';
import { getUnitsNeeded, type DataScreenResult, type UnitResult } from '../../lib/cabling/data';
import {
  formatInt, formatPort, formatUnitScreens, formatUnverified, getRuns, getUnitLetter,
} from '../../lib/cabling/text';
import { setPicked } from '../../lib/cabling/ui';
import { MAX_UNITS } from '../../lib/cabling/validate';
import type { MessageAction } from '../../lib/cabling/view';
import { formatCount } from '../../lib/names';
import IconButton from '../ui/IconButton';
import Menu, { type MenuEntry } from '../ui/Menu';
import AutoRouteButton from './AutoRouteButton';
import CablingSection from './CablingSection';
import { getScreenView } from './getScreenView';
import Messages from './Messages';
import type { CablingViewProps } from './types';

const COLUMNS = 'grid grid-cols-[10px_46px_62px_30px_80px_36px_1fr] items-center';
const LEVEL_TEXT = { ok: '', near: 'text-warning', over: 'text-danger' } as const;
const LEVEL_BAR = { ok: 'bg-fg-muted', near: 'bg-warning', over: 'bg-danger' } as const;
/** The type of the data of a dragged row. */
const DRAG_TYPE = 'application/x-screenmap-chain';

/** "P10 free", "P5 to P10 free"; several runs are listed. */
function formatFree(ports: readonly number[]): string {
  return `${getRuns(ports).map(([a, b]) => (a === b ? `P${a}` : `P${a} to P${b}`)).join(', ')} free`;
}

interface PortsSectionProps extends CablingViewProps {
  onSelectScreen: (id: string) => void;
}

/** The chains of the screen with their ports; with two units and more, the ports of all screens unit by unit. */
export default function PortsSection(props: PortsSectionProps) {
  const { patterns, cabling, dispatch, ui, onUiChange, onSelectScreen } = props;
  const view = getScreenView(props);
  const { screen, dataResult, data, messages, picked } = view;
  const { units, screens: results } = data.result;
  const grouped = units.length > 1;
  const backup = cabling.controller.backup;
  const [dragOver, setDragOver] = useState<number | null>(null);
  // The unit of the row being dragged; the data of a drag cannot be read before the drop
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const pick = (id: string, chain: number) => {
    if (id !== screen.id) onSelectScreen(id);
    onUiChange((current) => setPicked(current, id, id === screen.id && picked === chain ? null : chain));
  };

  const getAction = (action: MessageAction) => {
    if (action === 'accept-ports') {
      return { label: 'Use the new ports', run: () => dispatch({ type: 'cabling/acceptPorts', id: screen.id }) };
    }
    if (action === 'backup-off') {
      return {
        label: 'Turn backup off',
        run: () => dispatch({ type: 'cabling/controller', patch: { backup: false } }),
      };
    }
    const needed = Math.min(MAX_UNITS, getUnitsNeeded(patterns, cabling));
    const more = needed - cabling.controller.units;
    if (more <= 0) return null;
    return {
      label: `Add ${formatCount(more, 'unit')}`,
      run: () => dispatch({ type: 'cabling/controller', patch: { units: needed } }),
    };
  };

  /** What can be done with the picked chain. */
  const rowMenu = (result: DataScreenResult, chain: number): MenuEntry[] => {
    const port = result.chains[chain]!.port;
    const own = units[(port?.unit ?? 0) - 1];
    const others = units.filter((u) => u.unit !== port?.unit && u.freePorts.length > 0);
    return [
      ...others.map((u): MenuEntry => ({
        type: 'item',
        id: `unit-${u.unit}`,
        label: `Move to unit ${getUnitLetter(u.unit)}`,
        onSelect: () => dispatch({ type: 'cabling/moveToUnit', id: result.id, index: chain, unit: u.unit }),
      })),
      ...(own?.freePorts ?? []).map((free): MenuEntry => ({
        type: 'item',
        id: `port-${free}`,
        label: `Move to ${formatPort('P', free, own!.unit, units.length)}`,
        onSelect: () =>
          dispatch({ type: 'cabling/movePort', id: result.id, index: chain, port: { unit: own!.unit, port: free } }),
      })),
      {
        type: 'item',
        id: 'delete',
        label: 'Delete chain',
        danger: true,
        onSelect: () => {
          dispatch({ type: 'cabling/deleteChain', mode: 'data', id: result.id, index: chain });
          onUiChange((current) => setPicked(current, result.id, null));
        },
      },
    ];
  };

  const row = (result: DataScreenResult, chain: number) => {
    const { port, backup: spare, panels, load } = result.chains[chain]!;
    const active = result.id === screen.id && picked === chain;
    const level = load?.level ?? 'ok';
    const label = port ? `P${port.port}` : `#${chain + 1}`;
    return (
      <div
        key={`${result.id}-${chain}`}
        draggable={grouped}
        onDragStart={(e: DragEvent) => {
          e.dataTransfer.setData(DRAG_TYPE, `${result.id}\n${chain}`);
          setDragFrom(port?.unit ?? null);
        }}
        onDragEnd={() => {
          setDragOver(null);
          setDragFrom(null);
        }}
        onClick={() => pick(result.id, chain)}
        className={`${COLUMNS} h-[22px] cursor-pointer rounded-control-sm text-caption tabular ${
          active ? 'bg-selected' : 'hover:bg-hover'
        } ${level === 'over' ? 'text-danger' : 'text-fg'}`}
      >
        <span
          aria-hidden
          className="size-2.5 rounded-[2px] bg-fg-muted"
          style={port ? { background: getChainColor(port.port - 1) } : undefined}
        />
        <button
          type="button"
          data-chain-row
          aria-pressed={active}
          aria-label={`${label} of ${result.name}`}
          className="cursor-pointer truncate pl-1.5 text-left"
          onClick={(e) => {
            e.stopPropagation();
            pick(result.id, chain);
          }}
        >
          {label}
        </button>
        <span className="truncate text-fg-muted">{spare !== null ? `B${spare}` : backup ? '-' : ''}</span>
        <span className="text-right">{panels.length}</span>
        <span className="text-right">{load ? formatInt(load.px) : '-'}</span>
        <span className="flex justify-center" onClick={(e) => e.stopPropagation()}>
          {active ? (
            <Menu
              label={`Actions for ${label}`}
              items={rowMenu(result, chain)}
              renderTrigger={(trigger) => (
                <button
                  {...trigger}
                  type="button"
                  aria-label={`Actions for ${label}`}
                  className="flex h-5 w-7 cursor-pointer items-center justify-center rounded-control-sm hover:bg-hover"
                >
                  <MoreHorizontal size={14} aria-hidden />
                </button>
              )}
            />
          ) : (
            !grouped &&
            load && (
              <span aria-hidden className="h-1 w-[26px] bg-raised">
                <span className={`block h-full ${LEVEL_BAR[level]}`} style={{ width: `${Math.min(100, load.percent)}%` }} />
              </span>
            )
          )}
        </span>
        <span className={`text-right ${LEVEL_TEXT[level]}`}>{load ? `${load.percent}%` : '-'}</span>
      </div>
    );
  };

  const unitGroup = (unit: UnitResult) => {
    const closed = ui.closedUnits.includes(unit.unit);
    const name = `Unit ${getUnitLetter(unit.unit)}`;
    const onUnit = results.flatMap((result) =>
      result.chains.flatMap((chain, i) => (chain.port?.unit === unit.unit ? [{ result, i, port: chain.port.port }] : [])),
    );
    // A full unit takes no chain of another one, and says so under the pointer
    const full = unit.freePorts.length === 0 && dragFrom !== unit.unit;
    const hovered = dragOver === unit.unit;
    return (
      <Fragment key={unit.unit}>
        <button
          type="button"
          aria-expanded={!closed}
          onClick={() =>
            onUiChange((current) => ({
              ...current,
              closedUnits: closed
                ? current.closedUnits.filter((u) => u !== unit.unit)
                : [...current.closedUnits, unit.unit],
            }))
          }
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            if (!full) e.preventDefault();
            setDragOver(unit.unit);
          }}
          onDragLeave={() => setDragOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(null);
            const [id, chain] = e.dataTransfer.getData(DRAG_TYPE).split('\n');
            if (id) dispatch({ type: 'cabling/moveToUnit', id, index: Number(chain), unit: unit.unit });
          }}
          className={`flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-control-sm text-left text-caption tabular hover:bg-hover ${
            hovered && !full ? 'bg-selected' : ''
          }`}
        >
          <ChevronDown size={14} aria-hidden className={`shrink-0 text-fg-muted ${closed ? '-rotate-90' : ''}`} />
          {/* Not by color alone */}
          {unit.level === 'over' && <TriangleAlert size={14} aria-label="Over the limit" className="shrink-0 text-danger" />}
          <span className="shrink-0 font-semibold text-fg">{name}</span>
          <span className={`min-w-0 flex-1 truncate ${hovered && full ? 'text-warning' : 'text-fg-muted'}`}>
            {hovered && full ? 'No free port' : formatUnitScreens(unit.screens)}
          </span>
          <span className="shrink-0 text-fg-muted">
            {unit.used} of {unit.slots}
          </span>
          <span className={`w-9 shrink-0 text-right ${LEVEL_TEXT[unit.level] || 'text-fg'}`}>
            {unit.percent === null ? '-' : `${unit.percent}%`}
          </span>
        </button>
        {!closed && (
          <>
            {onUnit.sort((a, b) => a.port - b.port).map(({ result, i }) => row(result, i))}
            {unit.freePorts.length > 0 && (
              <p className="truncate pl-4 text-caption leading-[22px] text-fg-subtle">{formatFree(unit.freePorts)}</p>
            )}
          </>
        )}
      </Fragment>
    );
  };

  const hand = dataResult.edited;
  const note = dataResult.routed
    ? grouped
      ? `${units.length} units, ${hand ? 'by hand' : 'auto'}`
      : hand ? 'edited by hand' : 'automatic'
    : grouped ? `${units.length} units` : undefined;
  // Chains without a port are in no unit
  const loose = grouped
    ? results.flatMap((result) => result.chains.flatMap((chain, i) => (chain.port ? [] : [{ result, i }])))
    : [];

  return (
    <CablingSection
      id="ports"
      title="Ports"
      note={note}
      actions={
        <>
          {data.result.capacity && cabling.controller.units < MAX_UNITS && (
            <IconButton
              label="Add unit"
              icon={<Plus size={16} aria-hidden />}
              onClick={() =>
                dispatch({ type: 'cabling/controller', patch: { units: cabling.controller.units + 1 } })
              }
            />
          )}
          {/* Open, Routing has this button; its place is kept, so that nothing in the header moves */}
          <div className={ui.collapsed.routing ? 'flex' : 'invisible flex'}>
            <AutoRouteButton
              screenName={screen.screenName}
              edited={hand}
              onRoute={() => dispatch({ type: 'cabling/autoRoute', mode: 'data', id: screen.id })}
            />
          </div>
        </>
      }
      ui={ui}
      onUiChange={onUiChange}
    >
      <Messages messages={messages} getAction={getAction} />
      {!data.result.capacity ? (
        <p className="text-caption text-fg-subtle">No result without the limit of a port.</p>
      ) : !dataResult.routed && !grouped ? (
        <p className="text-caption text-fg-subtle">Not routed yet.</p>
      ) : (
        <div className="flex flex-col">
          <div aria-hidden className={`${COLUMNS} h-[18px] text-caption text-fg-muted`}>
            <span />
            <span className="pl-1.5">Port</span>
            <span>{backup ? 'Backup' : ''}</span>
            <span className="text-right">Panels</span>
            <span className="text-right">Pixels</span>
            <span />
            <span className="text-right">Load</span>
          </div>
          {grouped ? (
            <>
              {units.map(unitGroup)}
              {loose.length > 0 && <p className="pt-1 text-caption text-fg-muted">Without a port</p>}
              {loose.map(({ result, i }) => row(result, i))}
            </>
          ) : (
            dataResult.chains.map((_, i) => row(dataResult, i))
          )}
        </div>
      )}
      {dataResult.routed && data.result.capacity && (
        <p className="text-caption text-fg-subtle">
          {hand
            ? `${screen.screenName} is edited by hand: its port numbers stay fixed.`
            : `${screen.screenName} is automatic: chains and ports are computed.`}
        </p>
      )}
      {formatUnverified(data.result.unverified).map((text) => (
        <p key={text} className="text-caption text-fg-subtle">
          {text}
        </p>
      ))}
    </CablingSection>
  );
}
