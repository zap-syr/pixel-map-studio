import { useEffect, useRef } from 'react';
import { isTextInput } from '../lib/domFocus';
import { getZoomShortcut, type ZoomShortcut } from '../lib/zoomShortcuts';

/** Window-level zoom shortcuts (Shift+1 fit, Shift+0 100%, + and -) that leave text fields and widgets alone. */
export function useZoomShortcuts(handlers: Readonly<Record<ZoomShortcut, () => void>>) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTextInput(e.target)) return;
      const action = getZoomShortcut(e);
      if (!action) return;
      e.preventDefault();
      latest.current[action]();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
