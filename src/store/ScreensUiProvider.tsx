import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScreensUiContext, type ManualPreviewView, type ScreensSectionId, type ScreensUiContextValue } from './ScreensUiContext';

/** Keeps the Screens view UI state (selection, collapsed sections, preview zoom/pan) alive across view switches. */
export function ScreensUiProvider({ children }: { children: ReactNode }) {
  const [selection, setSelectionState] = useState<{ ids: readonly string[]; anchorId: string | null }>({
    ids: [],
    anchorId: null,
  });
  const [collapsed, setCollapsed] = useState<Record<ScreensSectionId, boolean>>({ settings: false, elements: false });
  const previewView = useRef<ManualPreviewView | null>(null);
  const getPreviewView = useCallback(() => previewView.current, []);
  const setPreviewView = useCallback((view: ManualPreviewView | null) => {
    previewView.current = view;
  }, []);

  const value = useMemo<ScreensUiContextValue>(
    () => ({
      selectionIds: selection.ids,
      anchorId: selection.anchorId,
      setSelection: (ids, anchorId) => setSelectionState({ ids, anchorId }),
      collapsed,
      toggleSection: (id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] })),
      getPreviewView,
      setPreviewView,
    }),
    [selection, collapsed, getPreviewView, setPreviewView],
  );

  return <ScreensUiContext.Provider value={value}>{children}</ScreensUiContext.Provider>;
}
