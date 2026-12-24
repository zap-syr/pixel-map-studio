import { useLayoutEffect, useRef, useState } from 'react';
import type { Size } from '../types/canvas';

/** Tracks an element size via ResizeObserver. The element has no padding or border. */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = ({ width, height }: Size) =>
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    // Measured before the first paint: the observer reports only after it, which showed an empty stage for a moment
    update(el.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) => {
      if (entry) update(entry.contentRect);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, size] as const;
}
