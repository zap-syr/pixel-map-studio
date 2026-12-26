import type { DomainId } from '../lib/domains';
import type { CablingMode } from './cabling';

export type AppMode = 'generator' | 'canvas' | 'cabling' | 'outputs';

/** A fact of a status bar; the object form says in a tooltip what its short text leaves out. */
export type StatusMetric = string | { text: string; tooltip: string };

/** How tall the controls are (lib/density.ts). */
export type Density = 'comfortable' | 'compact';

/** Views of the Projection domain. */
export type ProjectionView = 'surfaces' | 'projectors';

/** What is on screen, as far as a change can be made there: an undo goes back to it. */
export interface AppPlace {
  domain: DomainId;
  /** The view of the LED Wall domain. */
  mode: AppMode;
  projectionView: ProjectionView;
  /** Data or Power of the Cabling view. */
  cablingMode: CablingMode;
  /** The PDF export dialog is open. */
  pdf: boolean;
  /** The custom page its editor shows; null for the main column of the dialog. */
  pageId: string | null;
}
