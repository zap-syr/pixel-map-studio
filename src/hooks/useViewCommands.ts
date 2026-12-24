/**
 * What the View and Help commands need from the window itself: their keys, and for the system menu of macOS the
 * state of the page. Used once, by the top bar.
 */
import { useEffect } from 'react';
import { matchViewShortcut } from '../lib/appCommands';
import { blocksZoomKeys, isModalOpen } from '../lib/domFocus';
import { getDesktop, getMenuPlatform } from '../lib/platform';
import { runViewCommandFrom } from '../store/viewCommands';
import { useViewState } from '../store/viewStore';

export function useViewCommands() {
  useEffect(() => {
    const platform = getMenuPlatform();
    const onKey = (e: KeyboardEvent) => {
      // An open menu has run the command itself
      if (e.defaultPrevented) return;
      const match = matchViewShortcut(e, platform);
      if (!match) return;
      if (!match.modified && blocksZoomKeys(e.target)) return;
      // Also with a dialog open: the zoom of the page must never follow
      e.preventDefault();
      if (isModalOpen() || (match.id === 'fullScreen' && e.repeat)) return;
      runViewCommandFrom('key', match.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { density, zoomable, zoomIn, zoomOut, shortcuts } = useViewState();
  useEffect(() => {
    const desktop = getDesktop();
    if (desktop?.platform === 'darwin') desktop.showMenuState({ density, zoomable, zoomIn, zoomOut, shortcuts });
  }, [density, zoomable, zoomIn, zoomOut, shortcuts]);
}
