import { useEffect, useRef } from 'react';
import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getTotalResolution } from '../lib/calc';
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

  const scale =
    !error && containerSize.width > 0 && containerSize.height > 0
      ? Math.min(containerSize.width / width, containerSize.height / height)
      : 0;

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
              width: Math.floor(width * scale),
              height: Math.floor(height * scale),
              imageRendering: scale > 1 ? 'pixelated' : 'auto',
            }}
          />
        )}
      </div>
      {!error && (
        <p className="text-center text-xs text-gray-400">
          {width} x {height} px · scale {Math.round(scale * 100)}%
        </p>
      )}
    </div>
  );
}
