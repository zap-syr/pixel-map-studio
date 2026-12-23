import { useEffect, useRef } from 'react';
import { drawAppIcon } from '../lib/appIcon';

/** The app icon as drawn into the patterns, `size` CSS px square. */
export default function AppIcon({ size }: { size: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const px = Math.round(size * window.devicePixelRatio);
    canvas.width = px;
    canvas.height = px;
    drawAppIcon(ctx, { x: 0, y: 0, w: px, h: px }, 0);
  }, [size]);

  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden />;
}
