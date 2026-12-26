import { formatCount } from '../../lib/names';
import { getProjectorColor, getProjectorName, getThrowDistance, type SurfaceMetrics } from '../../lib/projection';
import { shortName } from '../../lib/projectorText';
import { formatMetersShort } from '../../lib/surfaceText';
import { THEMES, lighten } from '../../lib/themes';
import { TOP_VIEW, getTopView } from '../../lib/topView';
import { formatLength } from '../../lib/units';
import { useUnits } from '../../store/appSettingsStore';
import type { SurfaceConfig } from '../../types/surface';

interface TopViewFigureProps {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  selected: number;
}

const { width, height, wallY } = TOP_VIEW;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Top view: the wall, the projectors of the chosen row and their beams, to scale. */
export default function TopViewFigure({ surface: s, metrics, selected }: TopViewFigureProps) {
  const svgClass = 'h-auto w-full max-w-[420px] overflow-visible text-caption tabular';
  const units = useUnits();
  if (metrics.simple) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Top view: no projectors on this surface"
        className={svgClass}
      >
        <line x1={24} x2={276} y1={wallY} y2={wallY} stroke="var(--border-control)" strokeWidth={3} />
        <text x={24} y={12} className="fill-fg-muted">
          Wall
        </text>
        <text x={width / 2} y={86} textAnchor="middle" className="fill-fg-muted">
          No projectors on this surface
        </text>
      </svg>
    );
  }

  const view = getTopView(s, metrics, selected);
  const { lensY, distanceX: dx } = view;
  const midY = (wallY + lensY) / 2;
  // The role hides the texts inside, so the name has to say what they show
  const label = `Top view: ${formatCount(view.beams.length, 'projector')}, ${formatLength(getThrowDistance(s, metrics), units, formatMetersShort)} from the wall`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={svgClass}>
      <text x={clamp(view.wall.x1, 0, 260)} y={12} className="fill-fg-muted">
        Wall
      </text>
      {view.beams.map(({ index, x1, x2, cx, selected: on }) => {
        const color = lighten(THEMES[getProjectorColor(s, index)].main, 0.2);
        return (
          <path
            key={index}
            d={`M${x1} ${wallY} L${x2} ${wallY} L${cx} ${lensY} Z`}
            fill={color}
            fillOpacity={on ? 0.42 : 0.16}
            stroke={color}
            strokeOpacity={on ? 1 : 0.4}
            className="mix-blend-screen"
          />
        );
      })}
      <line
        x1={view.image.x1}
        x2={view.image.x2}
        y1={wallY}
        y2={wallY}
        stroke="var(--border-control)"
        strokeDasharray="2 3"
      />
      <line x1={view.wall.x1} x2={view.wall.x2} y1={wallY} y2={wallY} stroke="var(--text-1)" strokeWidth={3} />
      {view.beams.map(({ index, cx, half, selected: on }) => (
        <rect
          key={index}
          x={cx - half}
          y={lensY}
          width={half * 2}
          height={9}
          rx={2}
          fill={lighten(THEMES[getProjectorColor(s, index)].main, 0.2)}
          fillOpacity={on ? 1 : 0.55}
        />
      ))}
      {view.beams
        .filter((b) => b.selected)
        .map(({ index, cx }) => (
          <text key={index} x={clamp(cx, 20, 280)} y={lensY + 23} textAnchor="middle" className="fill-fg font-medium">
            {shortName(getProjectorName(s, index))}
          </text>
        ))}
      <path
        d={`M${dx - 4} ${wallY} h8 M${dx} ${wallY} V${lensY} M${dx - 4} ${lensY} h8`}
        fill="none"
        stroke="var(--border-control-hover)"
      />
      {/* A short bracket has no room for the word */}
      {lensY - wallY > 56 && (
        <text textAnchor="middle" transform={`translate(${dx - 7} ${midY}) rotate(-90)`} className="fill-fg-muted">
          Distance
        </text>
      )}
    </svg>
  );
}
