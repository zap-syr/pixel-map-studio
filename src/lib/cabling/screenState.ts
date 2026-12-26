// What is computed for one screen in one mode. The stage, the sidebar, the printed pages and the PNG all read it
// here, so that they cannot say different things. Pure.
import type { CablingMode, CablingSetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { createScreenCabling } from './defaults';
import { cablingSelectors } from './selectors';
import { getDataChains, getDataMessages, getPowerChains, getPowerMessages } from './view';

export function getScreenCablingState(
  screens: readonly PatternConfig[],
  cabling: CablingSetup,
  screen: PatternConfig,
  mode: CablingMode,
) {
  const index = screens.indexOf(screen);
  const data = cablingSelectors.data(screens, cabling);
  const power = cablingSelectors.power(screens, cabling);
  const own = cabling.screens[screen.id] ?? createScreenCabling();
  const dataResult = data.result.screens[index]!;
  const powerResult = power.project.screens[index]!;
  const isData = mode === 'data';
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
    routed: isData ? dataResult.routed : powerResult.routed,
    edited: isData ? dataResult.edited : powerResult.edited,
    unconnected: isData ? dataResult.unconnected : powerResult.unconnected,
  };
}

export type ScreenCablingState = ReturnType<typeof getScreenCablingState>;
