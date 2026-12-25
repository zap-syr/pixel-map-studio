import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { pruneIds, toggleAllIds, toggleId } from '../lib/checkedIds';
import { OutputsUiContext, type OutputsUiContextValue, type OutputsView, type SplitRequest } from './OutputsUiContext';
import { useOutputs } from './useOutputs';

/** Keeps the UI state of the Outputs view (checked maps, export option, scrolls, zoom) across view switches. */
export function OutputsUiProvider({ children }: { children: ReactNode }) {
  const { maps } = useOutputs();
  const [storedChecked, setStoredChecked] = useState<ReadonlySet<string>>(new Set());
  const [transparent, setTransparent] = useState(false);
  const [split, setSplit] = useState<SplitRequest | null>(null);
  const openSplit = useCallback((request: SplitRequest) => setSplit(request), []);
  const closeSplit = useCallback(() => setSplit(null), []);
  const libraryScroll = useRef(0);
  const getLibraryScroll = useCallback(() => libraryScroll.current, []);
  const setLibraryScroll = useCallback((top: number) => {
    libraryScroll.current = top;
  }, []);
  const mapListScroll = useRef(0);
  const getMapListScroll = useCallback(() => mapListScroll.current, []);
  const setMapListScroll = useCallback((top: number) => {
    mapListScroll.current = top;
  }, []);
  const views = useRef(new Map<string, OutputsView>());
  const getView = useCallback((key: string) => views.current.get(key), []);
  const setView = useCallback((key: string, view: OutputsView) => {
    views.current.set(key, view);
  }, []);

  // Ids of deleted maps (and of a replaced project) are ignored
  const mapIds = useMemo(() => maps.map((m) => m.id), [maps]);
  const checkedIds = useMemo(() => pruneIds(storedChecked, mapIds), [storedChecked, mapIds]);

  const value = useMemo<OutputsUiContextValue>(
    () => ({
      split,
      openSplit,
      closeSplit,
      checkedIds,
      toggleChecked: (id) => setStoredChecked(toggleId(checkedIds, id)),
      toggleAllChecked: () => setStoredChecked(toggleAllIds(checkedIds, mapIds)),
      check: (id) => setStoredChecked((stored) => new Set(stored).add(id)),
      transparent,
      setTransparent,
      getLibraryScroll,
      setLibraryScroll,
      getMapListScroll,
      setMapListScroll,
      getView,
      setView,
    }),
    [split, openSplit, closeSplit, checkedIds, mapIds, transparent, getLibraryScroll, setLibraryScroll, getMapListScroll, setMapListScroll, getView, setView],
  );

  return <OutputsUiContext.Provider value={value}>{children}</OutputsUiContext.Provider>;
}
