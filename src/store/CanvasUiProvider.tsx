import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { pruneIds, toggleAllIds, toggleId } from '../lib/checkedIds';
import { CanvasUiContext, type CanvasUiContextValue, type CanvasView } from './CanvasUiContext';
import { useCanvases } from './useCanvases';

/** Keeps the Canvas sidebar UI state (checked canvases, export option, list scrolls) alive across view switches. */
export function CanvasUiProvider({ children }: { children: ReactNode }) {
  const { canvases } = useCanvases();
  const [storedChecked, setStoredChecked] = useState<ReadonlySet<string>>(new Set());
  const [transparent, setTransparent] = useState(false);
  const libraryScroll = useRef(0);
  const getLibraryScroll = useCallback(() => libraryScroll.current, []);
  const setLibraryScroll = useCallback((top: number) => {
    libraryScroll.current = top;
  }, []);
  const canvasListScroll = useRef(0);
  const getCanvasListScroll = useCallback(() => canvasListScroll.current, []);
  const setCanvasListScroll = useCallback((top: number) => {
    canvasListScroll.current = top;
  }, []);

  const views = useRef(new Map<string, CanvasView>());
  const getCanvasView = useCallback((key: string) => views.current.get(key), []);
  const setCanvasView = useCallback((key: string, view: CanvasView) => {
    views.current.set(key, view);
  }, []);

  // Ids of deleted canvases (and of a replaced project) are ignored: only existing canvases count as checked
  const canvasIds = useMemo(() => canvases.map((c) => c.id), [canvases]);
  const checkedIds = useMemo(() => pruneIds(storedChecked, canvasIds), [storedChecked, canvasIds]);

  const value = useMemo<CanvasUiContextValue>(
    () => ({
      checkedIds,
      toggleChecked: (id) => setStoredChecked(toggleId(checkedIds, id)),
      toggleAllChecked: () => setStoredChecked(toggleAllIds(checkedIds, canvasIds)),
      check: (id) => setStoredChecked((stored) => new Set(stored).add(id)),
      transparent,
      setTransparent,
      getLibraryScroll,
      setLibraryScroll,
      getCanvasListScroll,
      setCanvasListScroll,
      getCanvasView,
      setCanvasView,
    }),
    [checkedIds, canvasIds, transparent, getLibraryScroll, setLibraryScroll, getCanvasListScroll, setCanvasListScroll, getCanvasView, setCanvasView],
  );

  return <CanvasUiContext.Provider value={value}>{children}</CanvasUiContext.Provider>;
}
