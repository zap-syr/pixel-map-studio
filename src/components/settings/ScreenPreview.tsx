import { useEffect, useMemo, useRef } from 'react';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import type { ScreenDefaults } from '../../lib/appSettings';
import { formatResolution, getCanvasLimitError, getPreviewPanelRes, getTotalResolution } from '../../lib/calc';
import { drawPattern } from '../../lib/drawPattern';
import { getScreenMetrics } from '../../lib/screenLabels';
import type { PatternConfig } from '../../types/pattern';

/** The box of the picture, px. */
const WIDTH = 272;
const HEIGHT = 153;

/** What a new screen will look like, drawn as the preview of the Screens view draws it, and what it measures. */
export default function ScreenPreview({ screen }: { screen: ScreenDefaults }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoVersion = useLogoImagesVersion();
  const pattern = useMemo<PatternConfig>(
    () => ({ ...screen, id: 'new-screen', screenName: 'SCREEN', removedPanels: [] }),
    [screen],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Cells in the proportions of the panel in mm, with the resolution of the screen written on it
    const cell = getPreviewPanelRes(pattern);
    const drawn: PatternConfig = { ...pattern, panelResX: cell.x, panelResY: cell.y };
    const real = getTotalResolution(pattern);
    const view = getTotalResolution(drawn);
    if (getCanvasLimitError(real.width, real.height) ?? getCanvasLimitError(view.width, view.height)) {
      canvas.width = canvas.height = 0;
      return;
    }
    const fit = Math.min(WIDTH / view.width, HEIGHT / view.height);
    canvas.style.width = `${view.width * fit}px`;
    canvas.style.height = `${view.height * fit}px`;
    // Twice the box, so that the picture stays sharp on a dense display
    canvas.width = Math.max(1, Math.round(view.width * fit * 2));
    canvas.height = Math.max(1, Math.round(view.height * fit * 2));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(canvas.width / view.width, canvas.height / view.height);
    drawPattern(ctx, drawn, { resolutionStamp: formatResolution(pattern) });
    // logoVersion redraws once a custom logo image has been decoded
  }, [pattern, logoVersion]);

  const [resolution, size] = getScreenMetrics(pattern);

  return (
    <>
      <div className="mt-1 flex h-[153px] w-68 items-center justify-center">
        <canvas ref={canvasRef} role="img" aria-label="Preview of a new screen" className="block" />
      </div>
      <p className="mt-0.5 truncate text-caption text-fg-subtle tabular">{`${resolution}, ${size}`}</p>
    </>
  );
}
