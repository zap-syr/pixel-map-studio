/** Runs the commands of the View and Help menus, for the menu bar, the keys and the system menu alike. */
import { helpMenu, type HelpCommandId, type ViewCommandId } from '../lib/appCommands';
import { isModalOpen } from '../lib/domFocus';
import { createCommandGate } from '../lib/fileCommands';
import { getDesktop } from '../lib/platform';
import { chooseDensity, viewStore } from './viewStore';

export type ViewOrHelpId = ViewCommandId | HelpCommandId;

/** The pages of the Help menu, the same on every platform. */
const URLS = new Map(helpMenu('windows').flatMap((e) => (e.type === 'command' && e.url ? [[e.id, e.url] as const] : [])));

/** One press of a key must not run its command twice on macOS (see createCommandGate). */
const passes = createCommandGate();

/** Nothing happens while a dialog or a question is open. */
export function runViewCommand(id: ViewOrHelpId): void {
  if (isModalOpen()) return;
  const zoom = viewStore.viewport();
  const state = viewStore.getState();
  const run: Record<ViewOrHelpId, () => void> = {
    zoomIn: () => state.zoomIn && zoom?.zoomIn(),
    zoomOut: () => state.zoomOut && zoom?.zoomOut(),
    fit: () => state.zoomable && zoom?.fit(),
    actualSize: () => state.zoomable && zoom?.actualSize(),
    densityComfortable: () => chooseDensity('comfortable'),
    densityCompact: () => chooseDensity('compact'),
    fullScreen: () => getDesktop()?.toggleFullScreen(),
    shortcuts: () => viewStore.openShortcuts(),
    // The desktop app hands the page to the system browser (electron/main.ts)
    releaseNotes: () => window.open(URLS.get('releaseNotes'), '_blank', 'noopener,noreferrer'),
    reportProblem: () => window.open(URLS.get('reportProblem'), '_blank', 'noopener,noreferrer'),
    about: () => viewStore.setAboutOpen(true),
  };
  run[id]();
}

/** A command from a key (`key`) or from the system menu (`menu`). */
export function runViewCommandFrom(from: 'key' | 'menu', id: ViewOrHelpId): void {
  if (passes(id, from, performance.now())) runViewCommand(id);
}
