import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { NO_SIDEBAR_SCROLL, type SidebarScroll } from '../lib/sidebarScroll';
import { ScreensUiContext, type ManualPreviewView, type ScreensSectionId, type ScreensUiContextValue } from './ScreensUiContext';

interface StoredSelection {
  ids: readonly string[];
  anchorId: string | null;
  /** The active screen when the set was stored. */
  activeId: string | null;
}

/** Keeps the Screens view UI state (selection, collapsed sections, preview zoom/pan) alive across view switches. */
export function ScreensUiProvider({ children }: { children: ReactNode }) {
  const [selection, setSelectionState] = useState<StoredSelection>({ ids: [], anchorId: null, activeId: null });
  const [collapsed, setCollapsed] = useState<Record<ScreensSectionId, boolean>>({ settings: false, elements: false });
  const previewView = useRef<ManualPreviewView | null>(null);
  const getPreviewView = useCallback(() => previewView.current, []);
  const setPreviewView = useCallback((view: ManualPreviewView | null) => {
    previewView.current = view;
  }, []);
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

  const value = useMemo<ScreensUiContextValue>(
    () => ({
      selectionIds: selection.ids,
      anchorId: selection.anchorId,
      selectionFor: selection.activeId,
      setSelection: (ids, anchorId, activeId) => setSelectionState({ ids, anchorId, activeId }),
      getListScroll,
      setListScroll,
      getSidebarScroll,
      setSidebarScroll,
      collapsed,
      toggleSection: (id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] })),
      getPreviewView,
      setPreviewView,
    }),
    [selection, collapsed, getPreviewView, setPreviewView, getListScroll, setListScroll, getSidebarScroll, setSidebarScroll],
  );

  return <ScreensUiContext.Provider value={value}>{children}</ScreensUiContext.Provider>;
}
