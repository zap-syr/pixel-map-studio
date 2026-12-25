/** Frames, pan and zoom of the output stage: fitted until the user moves it, and remembered for each map. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getFitScale, layoutFrames, zoomLayout, type FrameLayout } from '../../lib/outputMap/layout';
import {
  MAX_OUTPUT_ZOOM,
  MIN_OUTPUT_ZOOM,
  centerLayout,
  getFitViewport,
  getLayoutKey,
  getStageSpacing,
  getZoomScale,
  zoomOutputView,
} from '../../lib/outputMap/view';
import { BUTTON_ZOOM_STEP, clampScale, type ViewTransform } from '../../lib/viewZoom';
import { useOutputsUi } from '../../store/useOutputsUi';
import type { Size } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';

export function useOutputView(key: string, outputs: readonly MediaOutput[], size: Size) {
  const { getView, setView } = useOutputsUi();
  const stored = () => {
    const view = getView(key);
    return { key, view: view && !view.fitted ? view : null };
  };
  // Null while the view is the fitted one
  const [state, setState] = useState(stored);
  if (state.key !== key) setState(stored());
  const empty = outputs.length === 0;
  // A map that lost all its outputs starts over with the next ones
  if (state.key === key && empty && state.view) setState({ key, view: null });

  useEffect(() => {
    setView(state.key, state.view ?? { x: 0, y: 0, scale: 1, fitted: true });
  }, [state, setView]);

  const spacing = getStageSpacing(size.width);
  const layoutKey = getLayoutKey(outputs);
  // The frames depend only on the sizes of the outputs, not on what is in them
  const sources = useMemo(
    () =>
      layoutKey === ''
        ? []
        : layoutKey.split(',').map((part) => {
            const [id = '', sides = ''] = part.split(':');
            const [width = 0, height = 0] = sides.split('x').map(Number);
            return { id, width, height };
          }),
    [layoutKey],
  );
  const base = useMemo(() => {
    const free = getFitViewport(size);
    return layoutFrames(sources, getFitScale(sources, free, spacing), free.width, spacing);
  }, [sources, size, spacing]);
  const layoutAt = useCallback(
    (scale: number): FrameLayout => (scale === base.scale ? base : zoomLayout(base, sources, scale, spacing)),
    [base, sources, spacing],
  );

  const fitted = useMemo(() => centerLayout(base, size, base.scale), [base, size]);
  const view: ViewTransform = state.view ?? fitted;
  const layout = useMemo(() => layoutAt(view.scale), [layoutAt, view.scale]);

  const latest = useRef({ fitted, layoutAt, empty, size });
  useLayoutEffect(() => {
    latest.current = { fitted, layoutAt, empty, size };
  });

  /** A pan or zoom by the user; the view is not refitted after it. */
  const update = useCallback((change: (view: ViewTransform) => ViewTransform) => {
    if (latest.current.empty) return;
    setState((s) => ({ ...s, view: { ...change(s.view ?? latest.current.fitted), fitted: false } }));
  }, []);
  const fit = useCallback(() => setState((s) => (s.view ? { ...s, view: null } : s)), []);

  const center = () => ({ x: latest.current.size.width / 2, y: latest.current.size.height / 2 });
  const zoomBy = (factor: number) =>
    update((v) => zoomOutputView(v, getZoomScale(v.scale, factor), center(), latest.current.layoutAt));
  const zoomTo = (scale: number) =>
    update((v) =>
      zoomOutputView(v, clampScale(scale, MIN_OUTPUT_ZOOM, MAX_OUTPUT_ZOOM), center(), latest.current.layoutAt),
    );

  return {
    view,
    layout,
    spacing,
    layoutAt,
    update,
    fit,
    zoomIn: () => zoomBy(BUTTON_ZOOM_STEP),
    zoomOut: () => zoomBy(1 / BUTTON_ZOOM_STEP),
    zoomTo,
    canZoomIn: !empty && view.scale < MAX_OUTPUT_ZOOM,
    canZoomOut: !empty && view.scale > MIN_OUTPUT_ZOOM,
  };
}
