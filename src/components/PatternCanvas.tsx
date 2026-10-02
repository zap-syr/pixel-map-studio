import { useEffect, useRef } from 'react';
import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getPhysicalAspect, getPhysicalSizeM, getTotalResolution } from '../lib/calc';
import { drawPattern } from '../lib/drawPattern';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useElementSize } from '../hooks/useElementSize';

interface PatternCanvasProps {
  config: PatternConfig;
}

export default function PatternCanvas({ config }: PatternCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, containerSize] = useElementSize<HTMLDivElement>();
  const pattern = useDebouncedValue(config, 80);

  const { width, height } = getTotalResolution(pattern);
  const error = getCanvasLimitError(width, height);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || error) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) drawPattern(ctx, pattern);
  }, [pattern, width, height, error]);

  // The preview is shown in the physical proportions of the screen (panel size in mm);
  // the canvas itself and the exported PNG always keep the exact pixel resolution.
  const aspect = getPhysicalAspect(pattern);
  const boxWidth =
    !error && containerSize.width > 0 && containerSize.height > 0
      ? Math.min(containerSize.width, containerSize.height * aspect)
      : 0;
  const boxHeight = boxWidth / aspect;
  const scale = boxWidth / width;
  const stretched = Math.abs(aspect / (width / height) - 1) > 0.001;
  const physical = getPhysicalSizeM(pattern);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2">
      <div ref={containerRef} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {error ? (
          <p className="max-w-md rounded-md border border-red-500/40 bg-red-500/10 p-4 text-center text-sm text-red-300">
            {error}
          </p>
        ) : (
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Preview of ${pattern.screenName || 'untitled'} test pattern, ${width} by ${height} pixels`}
            className="shadow-lg shadow-black/50"
            style={{
              width: Math.floor(boxWidth),
              height: Math.floor(boxHeight),
              imageRendering: scale > 1 ? 'pixelated' : 'auto',
            }}
          />
        )}
      </div>
      {!error && (
        <p className="text-center text-xs text-gray-400">
          {width} x {height} px, scale {Math.round(scale * 100)}%
          {stretched && `, preview in physical proportions (${+physical.width.toFixed(3)} x ${+physical.height.toFixed(3)} m)`}
        </p>
      )}
    </div>
  );
}
