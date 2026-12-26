/**
 * What the View and Help menus show and act on: the zoom of the viewport on screen, its list of shortcuts, the
 * density, full screen and the About dialog. It lives outside React, as the viewports are far from the top bar and
 * the system menu of macOS asks from outside.
 */
import { useSyncExternalStore } from 'react';
import { applyDensity, loadDensity, saveDensity, type Density } from '../lib/density';

/** The zoom of a viewport, as its toolbar offers it. */
export interface ViewportControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  actualSize: () => void;
  /** There is something to zoom. */
  zoomable: boolean;
  canZoomIn: boolean;
  canZoomOut: boolean;
}

export interface ViewState {
  zoomable: boolean;
  zoomIn: boolean;
  zoomOut: boolean;
  /** The view on screen has a list of shortcuts. */
  shortcuts: boolean;
  density: Density;
  fullScreen: boolean;
  aboutOpen: boolean;
  settingsOpen: boolean;
  /** The section the settings were asked to open at. */
  settingsSection: string | null;
}

export function createViewStore(initialDensity: Density) {
  // The last one that came is on screen: a view that leaves may do so after its successor came
  const viewports: ViewportControls[] = [];
  const lists: (() => void)[] = [];
  let density = initialDensity;
  let fullScreen = false;
  let aboutOpen = false;
  let settingsOpen = false;
  let settingsSection: string | null = null;

  const read = (): ViewState => {
    const viewport = viewports.at(-1);
    const zoomable = viewport?.zoomable ?? false;
    return {
      zoomable,
      zoomIn: zoomable && (viewport?.canZoomIn ?? false),
      zoomOut: zoomable && (viewport?.canZoomOut ?? false),
      shortcuts: lists.length > 0,
      density,
      fullScreen,
      aboutOpen,
      settingsOpen,
      settingsSection,
    };
  };
  let state = read();
  const listeners = new Set<() => void>();
  const changed = () => {
    const next = read();
    if ((Object.keys(next) as (keyof ViewState)[]).every((key) => next[key] === state[key])) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const add = <T,>(list: T[], entry: T) => {
    list.push(entry);
    changed();
    return () => {
      list.splice(list.indexOf(entry), 1);
      changed();
    };
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Returns what takes it out again. `changed` is to be called when its flags change. */
    addViewport: (viewport: ViewportControls) => add(viewports, viewport),
    changed,
    viewport: () => viewports.at(-1),
    addShortcutList: (open: () => void) => add(lists, open),
    openShortcuts: () => lists.at(-1)?.(),
    setDensity(next: Density) {
      density = next;
      changed();
    },
    setFullScreen(next: boolean) {
      fullScreen = next;
      changed();
    },
    setAboutOpen(next: boolean) {
      aboutOpen = next;
      changed();
    },
    setSettingsOpen(next: boolean, section: string | null = null) {
      settingsOpen = next;
      settingsSection = section;
      changed();
    },
  };
}

export const viewStore = createViewStore(loadDensity());

export const useViewState = (): ViewState => useSyncExternalStore(viewStore.subscribe, viewStore.getState);

export function chooseDensity(density: Density): void {
  applyDensity(density);
  saveDensity(density);
  viewStore.setDensity(density);
}
