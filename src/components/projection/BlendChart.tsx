import { useState, type PointerEvent } from 'react';
import { CHART, chartY, getRampPath, getSeam, probeChart } from '../../lib/blendChart';
import { getProjectorColor, getProjectorName, type SurfaceMetrics } from '../../lib/projection';
import { shortName } from '../../lib/projectorText';
import { lighten } from '../../lib/surfaceStage';
import { THEMES } from '../../lib/themes';
import type { SurfaceConfig } from '../../types/surface';

const CENTER = (CHART.left + CHART.right) / 2;
const ZONE_CENTER = (CHART.zoneStart + CHART.zoneEnd) / 2;
/** Baseline of the line of names under the chart. */
const NAMES_Y = 118;

interface BlendChartProps {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  /** The chosen projector, which decides the seam shown. */
  selected: number;
}

/** Light on the wall and level in the PNG across one seam; the pointer reads the shares at a point. */
export default function BlendChart({ surface: s, metrics, selected }: BlendChartProps) {
  const [probeX, setProbeX] = useState<number | null>(null);
  const seam = getSeam(metrics, selected);
  const drawn = seam && metrics.overlap > 0 ? seam : null;
  const names = seam?.map((i) => shortName(getProjectorName(s, i)));
  const [colorA, colorB] = (seam ?? [0, 0]).map((i) => lighten(THEMES[getProjectorColor(s, i)].main, 0.3));
  const probe = drawn && probeX !== null ? probeChart(probeX, s.blendRamps, s.blendCurve) : null;

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setProbeX(((e.clientX - box.left) / box.width) * CHART.width);
  };

  const line = (fadeIn: boolean, power: number, color: string | undefined, dotted = false) => (
    <path
      d={getRampPath(fadeIn, s.blendRamps, s.blendCurve, power)}
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap={dotted ? 'round' : undefined}
      strokeDasharray={dotted ? '0.1 4' : undefined}
    />
  );

  const emptyText = metrics.simple
    ? 'No projectors on this surface'
    : seam
      ? 'No overlap, nothing to blend'
      : 'One projector: no seam to blend';
  // Without ramps both give full light, so the sum is double
  const sum = s.blendRamps ? 1 : 2;

  return (
    <svg
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      // The role hides the texts inside, so the name has to say what they show
      aria-label={
        drawn
          ? `Overlap of ${drawn.map((i) => getProjectorName(s, i)).join(' and ')}: light adds up to ${sum * 100}%`
          : emptyText
      }
      onPointerMove={onPointerMove}
      onPointerLeave={() => setProbeX(null)}
      className="h-auto w-full max-w-[420px] overflow-visible text-caption tabular"
    >
      {[0, 1, 2].map((share) => (
        <g key={share}>
          <line x1={CHART.left} x2={CHART.right} y1={chartY(share)} y2={chartY(share)} stroke="var(--border-subtle)" />
          <text x={CHART.left - 6} y={chartY(share) + 4} textAnchor="end" className="fill-fg-muted">
            {share * 100}%
          </text>
        </g>
      ))}
      {!drawn ? (
        <text x={CENTER} y={chartY(1) + 26} textAnchor="middle" className="fill-fg-muted">
          {emptyText}
        </text>
      ) : (
        <>
          <rect
            x={CHART.zoneStart}
            y={CHART.top}
            width={CHART.zoneEnd - CHART.zoneStart}
            height={CHART.bottom - CHART.top}
            fill="rgb(255 255 255 / 0.05)"
          />
          {s.blendRamps && line(false, 1 / s.gamma, colorA, true)}
          {s.blendRamps && line(true, 1 / s.gamma, colorB, true)}
          {line(false, 1, colorA)}
          {line(true, 1, colorB)}
          <line
            x1={CHART.zoneStart}
            x2={CHART.zoneEnd}
            y1={chartY(sum)}
            y2={chartY(sum)}
            stroke={s.blendRamps ? 'var(--text-1)' : 'var(--warning)'}
            strokeWidth={2}
          />
          <text
            x={ZONE_CENTER}
            y={s.blendRamps ? chartY(1) - 8 : chartY(2) + 18}
            textAnchor="middle"
            className={`font-medium ${s.blendRamps ? 'fill-fg' : 'fill-warning'}`}
          >
            Total {sum * 100}%
          </text>
          {probe && probeX !== null ? (
            <>
              <line x1={probeX} x2={probeX} y1={CHART.top} y2={CHART.bottom} stroke="var(--text-2)" />
              <text x={ZONE_CENTER} y={NAMES_Y} textAnchor="middle" className="fill-fg font-medium">
                {names?.[0]} {probe.first}% + {names?.[1]} {probe.second}%
              </text>
            </>
          ) : (
            <g className="fill-fg-muted">
              <text x={(CHART.left + CHART.zoneStart) / 2} y={NAMES_Y} textAnchor="middle">
                {names?.[0]}
              </text>
              <text x={ZONE_CENTER} y={NAMES_Y} textAnchor="middle">
                Overlap
              </text>
              <text x={(CHART.zoneEnd + CHART.right) / 2} y={NAMES_Y} textAnchor="middle">
                {names?.[1]}
              </text>
            </g>
          )}
        </>
      )}
    </svg>
  );
}
