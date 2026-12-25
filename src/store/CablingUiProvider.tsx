import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createCablingUi, type CablingUi } from '../lib/cabling/ui';
import { NO_SIDEBAR_SCROLL, type SidebarScroll } from '../lib/sidebarScroll';
import type { ViewTransform } from '../lib/viewZoom';
import { CablingUiContext, type CablingUiContextValue } from './CablingUiContext';
import { getPlace, setPlace, usePlace } from './placeStore';

/** Keeps the UI state of the Cabling view (modes, sections, picked chains, checks, zoom, scroll) across view switches. */
export function CablingUiProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState(createCablingUi);
  // Data or Power lives with the place on screen, so that an undo can go back to it
  const mode = usePlace().cablingMode;
  const ui = useMemo(() => ({ ...stored, mode }), [stored, mode]);
  const latest = useRef(ui);
  useLayoutEffect(() => {
    latest.current = ui;
  });
  const updateUi = useCallback((update: (ui: CablingUi) => CablingUi) => {
    const next = update(latest.current);
    // A second update before the next render builds on the first
    latest.current = next;
    if (next.mode !== getPlace().cablingMode) setPlace({ cablingMode: next.mode });
    setStored(next);
  }, []);

  const views = useRef(new Map<string, ViewTransform | null>());
  const getView = useCallback((key: string) => views.current.get(key) ?? null, []);
  const setView = useCallback((key: string, view: ViewTransform | null) => {
    views.current.set(key, view);
  }, []);
  const scroll = useRef<SidebarScroll>(NO_SIDEBAR_SCROLL);
  const getScroll = useCallback(() => scroll.current, []);
  const setScroll = useCallback((next: SidebarScroll) => {
    scroll.current = next;
  }, []);

  const value = useMemo<CablingUiContextValue>(
    () => ({ ui, updateUi, getView, setView, getScroll, setScroll }),
    [ui, updateUi, getView, setView, getScroll, setScroll],
  );

  return <CablingUiContext.Provider value={value}>{children}</CablingUiContext.Provider>;
}
