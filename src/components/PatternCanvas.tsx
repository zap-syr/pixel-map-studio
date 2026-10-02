import { useEffect, useRef } from 'react';
import type { PatternConfig } from '../types/pattern';
import {
  formatResolution,
  getCanvasLimitError,
  getPhysicalSizeM,
  getPreviewPanelRes,
  getTotalResolution,
} from '../lib/calc';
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

  // Real resolution (what the exported PNG has)
  const real = getTotalResolution(pattern);

  // The preview is drawn with cells in the physical proportions of the panel (size in mm).
  // Only the cells follow the panel size; circles and texts are drawn undistorted.
  const previewPanel = getPreviewPanelRes(pattern);
  const previewPattern: PatternConfig = { ...pattern, panelResX: previewPanel.x, panelResY: previewPanel.y };
  const view = getTotalResolution(previewPattern);

  const error = getCanvasLimitError(real.width, real.height) ?? getCanvasLimitError(view.width, view.height);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || error) return;
    canvas.width = view.width;
    canvas.height = view.height;
    const ctx = canvas.getContext('2d');
    if (ctx) drawPattern(ctx, previewPattern, { resolutionStamp: formatResolution(pattern) });
    // previewPattern is derived from pattern, so depending on pattern is enough
  }, [pattern, view.width, view.height, error]);

  const scale =
    !error && containerSize.width > 0 && containerSize.height > 0
      ? Math.min(containerSize.width / view.width, containerSize.height / view.height)
      : 0;

  const pixelAspectDiffers = pattern.panelResX * pattern.physicalHeightMm !== pattern.panelResY * pattern.physicalWidthMm;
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
            aria-label={`Preview of ${pattern.screenName || 'untitled'} test pattern, ${real.width} by ${real.height} pixels`}
            className="shadow-lg shadow-black/50"
            style={{
              width: Math.floor(view.width * scale),
              height: Math.floor(view.height * scale),
              imageRendering: scale > 1 ? 'pixelated' : 'auto',
            }}
          />
        )}
      </div>
      {!error && (
        <div className="text-center text-xs text-gray-400">
          <p>
            {real.width} x {real.height} px, {+physical.width.toFixed(3)} x {+physical.height.toFixed(3)} m, preview
            scale {Math.round(scale * 100)}%
          </p>
          {pixelAspectDiffers && (
            <p className="text-amber-400/80">
              The preview cells follow the panel size in mm ({pattern.physicalWidthMm} x {pattern.physicalHeightMm}),
              but the PNG uses the panel resolution ({pattern.panelResX} x {pattern.panelResY} px). Set a matching
              resolution for identical cells.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
