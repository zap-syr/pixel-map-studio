import { useEffect, useState } from 'react';
import { readDocumentCanvasColors, sameCanvasColors, type CanvasColors } from '../lib/canvasColors';

/**
 * Canvas colors from the design tokens. Read once, and again when the root element's attributes change
 * (density, a future theme switch), so Konva shapes never keep stale colors.
 */
export function useCanvasColors(): CanvasColors {
  const [colors, setColors] = useState<CanvasColors>(() => readDocumentCanvasColors());

  useEffect(() => {
    const refresh = () => {
      const next = readDocumentCanvasColors();
      setColors((prev) => (sameCanvasColors(prev, next) ? prev : next));
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  return colors;
}
