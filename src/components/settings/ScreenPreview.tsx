import { useEffect, useMemo, useRef } from 'react';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import type { ScreenDefaults } from '../../lib/appSettings';
import { formatResolution, getCanvasLimitError, getPreviewPanelRes, getTotalResolution } from '../../lib/calc';
import { drawPattern } from '../../lib/drawPattern';
import { getScreenMetrics } from '../../lib/screenLabels';
import { useUnits } from '../../store/appSettingsStore';
import type { PatternConfig } from '../../types/pattern';

/** The box of the picture, px. */
const WIDTH = 272;
const HEIGHT = 153;

/** What a new screen will look like, drawn as the preview of the Screens view draws it, and what it measures. */
export default function ScreenPreview({ screen }: { screen: ScreenDefaults }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoVersion = useLogoImagesVersion();
  const units = useUnits();
  const pattern = useMemo<PatternConfig>(
    () => ({ ...screen, id: 'new-screen', screenName: 'SCREEN', removedPanels: [] }),
    [screen],
  );
  // Cells in the proportions of the panel in mm, with the resolution of the screen written on it
  const drawn = useMemo<PatternConfig>(() => {
    const cell = getPreviewPanelRes(pattern);
    return { ...pattern, panelResX: cell.x, panelResY: cell.y };
  }, [pattern]);
  const real = getTotalResolution(pattern);
  const view = getTotalResolution(drawn);
  // A grid too large to be drawn says why, as the Screens view does
  const error = getCanvasLimitError(real.width, real.height) ?? getCanvasLimitError(view.width, view.height);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = getTotalResolution(drawn);
    const fit = Math.min(WIDTH / size.width, HEIGHT / size.height);
    canvas.style.width = `${size.width * fit}px`;
    canvas.style.height = `${size.height * fit}px`;
    // Twice the box, so that the picture stays sharp on a dense display
    canvas.width = Math.max(1, Math.round(size.width * fit * 2));
    canvas.height = Math.max(1, Math.round(size.height * fit * 2));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(canvas.width / size.width, canvas.height / size.height);
    drawPattern(ctx, drawn, { resolutionStamp: formatResolution(pattern) });
    // logoVersion redraws once a custom logo image has been decoded; an error takes the canvas away for a while
  }, [pattern, drawn, error, logoVersion]);

  const [resolution, size] = getScreenMetrics(pattern, units);

  return (
    <>
      {/* Its top is level with the top of the Panel size field beside it */}
      <div className="mt-1.5 flex h-[153px] w-68 items-start justify-center">
        {error ? (
          <p className="w-full rounded-control border border-danger/40 bg-(--danger-bg) p-3 text-center text-caption text-danger">
            {error}
          </p>
        ) : (
          <canvas ref={canvasRef} role="img" aria-label="Preview of a new screen" className="block" />
        )}
      </div>
      <p className="truncate text-caption text-fg-subtle tabular">{`${resolution}, ${size}`}</p>
    </>
  );
}
