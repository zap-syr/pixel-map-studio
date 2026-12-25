import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { getWheelPlatform } from '../components/ui/textHelpers';
import { isModalOpen } from '../lib/domFocus';
import { listenSafariPinch } from '../lib/safariPinch';
import type { ViewGesture } from '../lib/viewZoom';
import { createWheelReader } from '../lib/wheelInput';
import { appSettings } from '../store/appSettingsStore';

/** Where the pointer is during a gesture. */
export interface GesturePointer {
  clientX: number;
  clientY: number;
  /** The mouse buttons held down. */
  buttons: number;
}

/**
 * Mouse wheel and touchpad over a viewport. `area` says what listens: the element of the ref, or the box around it,
 * which holds the zoom toolbar too, so that a pinch over the toolbar cannot zoom the page.
 */
export function useWheelGestures(
  ref: RefObject<HTMLElement | null>,
  onGesture: (gesture: ViewGesture, pointer: GesturePointer) => void,
  area: 'self' | 'parent' = 'self',
) {
  const handler = useRef(onGesture);
  useLayoutEffect(() => {
    handler.current = onGesture;
  });

  useEffect(() => {
    const element = area === 'parent' ? ref.current?.parentElement : ref.current;
    if (!element) return;
    const read = createWheelReader(getWheelPlatform(), () => appSettings.getState().scroll);
    const pinch = listenSafariPinch(element, ({ factor, ...pointer }) => {
      if (!isModalOpen()) handler.current({ kind: 'zoom', factor, smooth: true }, pointer);
    });
    // Native and not passive: the browser must neither scroll nor zoom the page
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // An inertia that began before a dialog opened still arrives here
      if (isModalOpen() || (e.ctrlKey && pinch.active())) return;
      const gesture = read(e);
      if (gesture) handler.current(gesture, e);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
      pinch.stop();
    };
  }, [ref, area]);
}
