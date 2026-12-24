import { useEffect, useLayoutEffect, useState } from 'react';
import { viewStore, type ViewportControls } from '../store/viewStore';

/** Offers the zoom of the viewport on screen to the View menu, the zoom keys and the system menu. */
export function useViewportCommands(controls: ViewportControls) {
  // One object for the life of the viewport, holding the handlers of the last render
  const [entry] = useState<ViewportControls>(() => ({ ...controls }));
  useLayoutEffect(() => {
    Object.assign(entry, controls);
    viewStore.changed();
  });
  useEffect(() => viewStore.addViewport(entry), [entry]);
}
