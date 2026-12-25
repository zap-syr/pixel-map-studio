/**
 * What the View and Help commands need from the window itself: their keys. And the state of the page for the system
 * menu of macOS, Edit included. Used once, by the top bar.
 */
import { useEffect } from 'react';
import { matchViewShortcut } from '../lib/appCommands';
import { blocksZoomKeys, isModalOpen } from '../lib/domFocus';
import { getDesktop, getMenuPlatform } from '../lib/platform';
import { getEditMenuState, subscribeEdit } from '../store/editStore';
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
    if (desktop?.platform !== 'darwin') return;
    let timer: number | undefined;
    let sent = '';
    const send = () => {
      const menu = { density, zoomable, zoomIn, zoomOut, shortcuts, edit: getEditMenuState() };
      const text = JSON.stringify(menu);
      // The main process builds the menu anew for every state
      if (text === sent) return;
      sent = text;
      desktop.showMenuState(menu);
    };
    // Once the focus has settled and the views are drawn
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(send);
    };
    later();
    // Edit follows the history, the lists, the focus and the end of a drag
    const events = ['focusin', 'focusout', 'pointerup'] as const;
    events.forEach((event) => window.addEventListener(event, later));
    const stop = subscribeEdit(later);
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, later));
      stop();
    };
  }, [density, zoomable, zoomIn, zoomOut, shortcuts]);
}
