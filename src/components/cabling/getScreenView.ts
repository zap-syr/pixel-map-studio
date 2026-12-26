import { cablingSelectors } from '../../lib/cabling/selectors';
import { getPicked } from '../../lib/cabling/ui';
import {
  getDataChains, getDataMessages, getPowerChains, getPowerMessages, getStageNotices,
} from '../../lib/cabling/view';
import { getScreenCabling } from '../../store/cablingReducer';
import type { CablingViewProps } from './types';

/**
 * Everything computed for the screen on show, in the mode on show: the stage and the sidebar read the same.
 * Cheap to call on every render, the work is kept by `cablingSelectors`.
 */
export function getScreenView({ patterns, activeId, cabling, ui }: Omit<CablingViewProps, 'dispatch' | 'onUiChange'>) {
  const screen = patterns.find((p) => p.id === activeId) ?? patterns[0]!;
  const index = patterns.indexOf(screen);
  const data = cablingSelectors.data(patterns, cabling);
  const power = cablingSelectors.power(patterns, cabling);
  const own = getScreenCabling(cabling, screen.id);
  const dataResult = data.result.screens[index]!;
  const powerResult = power.project.screens[index]!;
  const isData = ui.mode === 'data';
  const chains = isData
    ? getDataChains(dataResult, data.result.units.length)
    : getPowerChains(powerResult, cabling.supply);
  const found = (isData ? data : power).screens[index]!;
  const messages = isData
    ? getDataMessages(screen, data.result, found.findings, cabling.controller.backup)
    : getPowerMessages(powerResult, found.findings, cabling.supply, own.panelPower.preset);
  return {
    screen,
    data,
    power,
    own,
    dataResult,
    powerResult,
    chains,
    findings: found.findings,
    messages,
    notices: getStageNotices(found.findings, messages),
    picked: getPicked(ui, screen.id, chains.length),
    routed: isData ? dataResult.routed : powerResult.routed,
    edited: isData ? dataResult.edited : powerResult.edited,
    unconnected: isData ? dataResult.unconnected : powerResult.unconnected,
  };
}
