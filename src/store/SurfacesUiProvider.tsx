import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ManualView } from '../hooks/useViewportZoom';
import { NO_SIDEBAR_SCROLL, type SidebarScroll } from '../lib/sidebarScroll';
import { SurfacesUiContext, type SurfacesSectionId, type SurfacesUiContextValue } from './SurfacesUiContext';

interface StoredSelection {
  ids: readonly string[];
  anchorId: string | null;
  activeId: string | null;
}

/** Keeps the Surfaces view UI state (selection, collapsed sections, scrolls, stage zoom) across view switches. */
export function SurfacesUiProvider({ children }: { children: ReactNode }) {
  const [selection, setSelectionState] = useState<StoredSelection>({ ids: [], anchorId: null, activeId: null });
  const [collapsed, setCollapsed] = useState<Record<SurfacesSectionId, boolean>>({
    settings: false,
    grid: false,
    elements: false,
  });
  const listScroll = useRef<number | null>(null);
  const getListScroll = useCallback(() => listScroll.current, []);
  const setListScroll = useCallback((top: number) => {
    listScroll.current = top;
  }, []);
  const sidebarScroll = useRef(NO_SIDEBAR_SCROLL);
  const getSidebarScroll = useCallback(() => sidebarScroll.current, []);
  const setSidebarScroll = useCallback((scroll: SidebarScroll) => {
    sidebarScroll.current = scroll;
  }, []);
  const stageView = useRef<ManualView | null>(null);
  const getStageView = useCallback(() => stageView.current, []);
  const setStageView = useCallback((view: ManualView | null) => {
    stageView.current = view;
  }, []);
  const setSelection = useCallback(
    (ids: readonly string[], anchorId: string | null, activeId: string) => setSelectionState({ ids, anchorId, activeId }),
    [],
  );

  const value = useMemo<SurfacesUiContextValue>(
    () => ({
      selectionIds: selection.ids,
      anchorId: selection.anchorId,
      selectionFor: selection.activeId,
      setSelection,
      collapsed,
      toggleSection: (id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] })),
      getListScroll,
      setListScroll,
      getSidebarScroll,
      setSidebarScroll,
      getStageView,
      setStageView,
    }),
    [selection, collapsed, setSelection, getListScroll, setListScroll, getSidebarScroll, setSidebarScroll, getStageView, setStageView],
  );

  return <SurfacesUiContext.Provider value={value}>{children}</SurfacesUiContext.Provider>;
}
