import { getScreenCablingState } from '../../lib/cabling/screenState';
import { getPicked } from '../../lib/cabling/ui';
import { getStageNotices } from '../../lib/cabling/view';
import type { CablingViewProps } from './types';

/**
 * Everything computed for the screen on show, in the mode on show: the stage and the sidebar read the same.
 * Cheap to call on every render, the work is kept by `cablingSelectors`.
 */
export function getScreenView({ patterns, activeId, cabling, ui }: Omit<CablingViewProps, 'dispatch' | 'onUiChange'>) {
  const screen = patterns.find((p) => p.id === activeId) ?? patterns[0]!;
  const state = getScreenCablingState(patterns, cabling, screen, ui.mode);
  return {
    ...state,
    notices: getStageNotices(state.findings, state.messages),
    picked: getPicked(ui, screen.id, state.chains.length),
  };
}
