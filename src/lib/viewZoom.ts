/** Pan and zoom of a viewport: the screen position of the world origin plus the scale. */
export interface ViewTransform {
  x: number;
  y: number;
  scale: number;
}

/** Zoom step of the toolbar buttons and the + / - keys; the mouse wheel uses a finer step. */
export const BUTTON_ZOOM_STEP = 1.25;

export function clampScale(scale: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, scale));
}

/**
 * The view after multiplying the scale by `factor`, keeping the world point under `anchor` (a position in
 * viewport pixels) where it is. The result scale is limited to `min`..`max`, widened to include the current
 * scale: a view already past a limit (a tiny screen fitted at 5000%) is never pushed back by zooming further
 * in that direction, so "zoom in" never zooms out.
 */
export function zoomViewAround(
  view: ViewTransform,
  factor: number,
  anchor: { x: number; y: number },
  min: number,
  max: number,
): ViewTransform {
  if (!(view.scale > 0)) return view;
  const scale = clampScale(view.scale * factor, Math.min(min, view.scale), Math.max(max, view.scale));
  const worldX = (anchor.x - view.x) / view.scale;
  const worldY = (anchor.y - view.y) / view.scale;
  return { scale, x: anchor.x - worldX * scale, y: anchor.y - worldY * scale };
}

/**
 * What a wheel or pinch gesture does to a view: move it by screen pixels, or zoom it around the pointer.
 * `smooth` marks a zoom in proportion to the fingers, not by the steps of a wheel.
 */
export type ViewGesture = { kind: 'pan'; dx: number; dy: number } | { kind: 'zoom'; factor: number; smooth?: boolean };

export function applyViewGesture(
  view: ViewTransform,
  gesture: ViewGesture,
  anchor: { x: number; y: number },
  min: number,
  max: number,
): ViewTransform {
  if (gesture.kind === 'zoom') return zoomViewAround(view, gesture.factor, anchor, min, max);
  return { ...view, x: view.x + gesture.dx, y: view.y + gesture.dy };
}

/** The view at an exact scale (for example 100%), keeping the world point under `anchor` in place. */
export function setViewScaleAround(
  view: ViewTransform,
  scale: number,
  anchor: { x: number; y: number },
  min: number,
  max: number,
): ViewTransform {
  if (!(view.scale > 0)) return view;
  return zoomViewAround(view, scale / view.scale, anchor, min, max);
}
