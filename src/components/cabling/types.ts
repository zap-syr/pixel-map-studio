import type { CablingUi } from '../../lib/cabling/ui';
import type { CablingAction } from '../../store/cablingReducer';
import type { CablingSetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';

/** What the two parts of the Cabling view are given: the project's data, and how to change it. */
export interface CablingViewProps {
  patterns: readonly PatternConfig[];
  activeId: string;
  cabling: CablingSetup;
  dispatch: (action: CablingAction) => void;
  ui: CablingUi;
  onUiChange: (update: (ui: CablingUi) => CablingUi) => void;
}
