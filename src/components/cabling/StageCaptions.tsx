import type { Ref } from 'react';
import { Info } from 'lucide-react';
import {
  BACKUP_PILLS_TEXT, EDGE_NUMBERS_TEXT, GAPS_TEXT, PLANNING_NOTICE, POWER_PILLS_TEXT, REAR_NUMBERS_TEXT,
  UNIT_LINES_TEXT, VOLTAGE_TEXT, ZOOM_FOR_CIRCUITS_TEXT, ZOOM_FOR_PORTS_TEXT,
} from '../../lib/cabling/text';
import type { EmptyStage } from '../../lib/cabling/view';

/** The message of a stage without chains. */
export function EmptyMessage({ title, text }: EmptyStage) {
  return (
    <div className="rounded-control bg-panel/90 px-4 py-1.5 text-center">
      <p className="text-title font-semibold text-fg">{title}</p>
      <p className="text-body text-fg-muted">{text}</p>
    </div>
  );
}

interface Stack {
  empty?: EmptyStage;
  lines: readonly string[];
  /** The planning notice of the power side. */
  notice: boolean;
}

/** The tallest that each state of the stage can say, the long variants included. */
const TALLEST: Stack[] = [
  {
    lines: [`${BACKUP_PILLS_TEXT} ${ZOOM_FOR_PORTS_TEXT}`, GAPS_TEXT, EDGE_NUMBERS_TEXT, UNIT_LINES_TEXT,
      REAR_NUMBERS_TEXT],
    notice: false,
  },
  {
    lines: [`${POWER_PILLS_TEXT} ${ZOOM_FOR_CIRCUITS_TEXT}`, GAPS_TEXT, EDGE_NUMBERS_TEXT, REAR_NUMBERS_TEXT],
    notice: true,
  },
  {
    empty: { title: 'No circuits yet', text: VOLTAGE_TEXT },
    lines: [EDGE_NUMBERS_TEXT, REAR_NUMBERS_TEXT],
    notice: true,
  },
];

function CaptionStack({ empty, lines, notice, className }: Stack & { className: string }) {
  return (
    <div aria-hidden={className === 'invisible' || undefined} className={`flex flex-col items-center gap-1 ${className}`}>
      {empty && <EmptyMessage {...empty} />}
      {lines.map((line) => (
        <p key={line} className="rounded-control-sm bg-app/85 px-2 text-caption text-fg-muted">
          {line}
        </p>
      ))}
      {notice && (
        <p className="flex max-w-3xl items-start gap-2 rounded-control-sm bg-app/85 px-2 text-left text-caption text-fg-subtle">
          <Info size={14} aria-hidden className="mt-px shrink-0" />
          {PLANNING_NOTICE}
        </p>
      )}
    </div>
  );
}

interface StageCaptionsProps {
  /** Measures the block, whose height depends on the width of the stage only. */
  ref: Ref<HTMLDivElement>;
  lines: readonly string[];
  notice: boolean;
}

/**
 * The captions under the stage, in a block that always has the height of the longest they can be: the screen is
 * fitted above it, so nothing that appears in it may move the drawing.
 */
export default function StageCaptions({ ref, lines, notice }: StageCaptionsProps) {
  return (
    <div ref={ref} className="pointer-events-none absolute inset-x-6 bottom-14 grid grid-cols-1 text-center">
      {TALLEST.map((stack, i) => (
        <CaptionStack key={i} {...stack} className="invisible [grid-area:1/1]" />
      ))}
      <CaptionStack lines={lines} notice={notice} className="self-end [grid-area:1/1]" />
    </div>
  );
}
