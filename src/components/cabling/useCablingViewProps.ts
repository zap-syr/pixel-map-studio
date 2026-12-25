import { useCabling } from '../../store/useCabling';
import { useCablingUi } from '../../store/useCablingUi';
import { usePatterns } from '../../store/usePatterns';
import type { CablingViewProps } from './types';

/** The project's data and the view's state, as both parts of the Cabling view are given them. */
export function useCablingViewProps(): CablingViewProps {
  const { patterns, activePattern } = usePatterns();
  const { cabling, dispatch } = useCabling();
  const { ui, updateUi } = useCablingUi();
  return { patterns, activeId: activePattern.id, cabling, dispatch, ui, onUiChange: updateUi };
}
