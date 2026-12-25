import type { Ref } from 'react';
import { Info } from 'lucide-react';
import {
  BACKUP_PILLS_CAPTION, EDGE_NUMBERS_CAPTION, GAPS_CAPTION, PLANNING_NOTICE, PLANNING_SHORT, POWER_PILLS_CAPTION,
  REAR_NUMBERS_CAPTION, UNIT_LINES_CAPTION, VOLTAGE_TEXT, ZOOM_FOR_CIRCUITS_CAPTION, ZOOM_FOR_PORTS_CAPTION,
  type Caption,
} from '../../lib/cabling/text';
import type { EmptyStage } from '../../lib/cabling/view';
import Tooltip from '../ui/Tooltip';

/** The message of a stage without chains; `framed` where it may lie over the screen. */
export function EmptyMessage({ title, text, framed }: EmptyStage & { framed?: boolean }) {
  return (
    <div className={`rounded-control bg-panel/90 px-4 py-1.5 text-center ${framed ? 'border border-line' : ''}`}>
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
    lines: [`${BACKUP_PILLS_CAPTION.full} ${ZOOM_FOR_PORTS_CAPTION.full}`, GAPS_CAPTION.full,
      EDGE_NUMBERS_CAPTION.full, UNIT_LINES_CAPTION.full, REAR_NUMBERS_CAPTION.full],
    notice: false,
  },
  {
    lines: [`${POWER_PILLS_CAPTION.full} ${ZOOM_FOR_CIRCUITS_CAPTION.full}`, GAPS_CAPTION.full,
      EDGE_NUMBERS_CAPTION.full, REAR_NUMBERS_CAPTION.full],
    notice: true,
  },
  {
    empty: { title: 'No circuits yet', text: VOLTAGE_TEXT },
    lines: [EDGE_NUMBERS_CAPTION.full, REAR_NUMBERS_CAPTION.full],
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

/** All captions in one line that is cut off where the stage ends, with the whole texts in its tooltip. */
function CaptionLine({ lines, notice }: { lines: readonly Caption[]; notice: boolean }) {
  if (lines.length === 0 && !notice) return null;
  // The planning notice first, so that it is never the part that is cut off
  const short = [...(notice ? [PLANNING_SHORT] : []), ...lines.map((line) => line.short)].join(' | ');
  const full = [...(notice ? [PLANNING_NOTICE] : []), ...lines.map((line) => line.full)].join(' ');
  return (
    <Tooltip content={full} maxWidth={360} className="pointer-events-auto min-w-0">
      <p tabIndex={0} className="flex min-w-0 items-center gap-1.5 rounded-control-sm bg-app/85 px-2 text-caption text-fg-muted">
        <Info size={14} aria-hidden className="shrink-0" />
        <span className="truncate">{short}</span>
      </p>
    </Tooltip>
  );
}

interface StageCaptionsProps {
  /** Measures the block of the high stage, whose height depends on the width of the stage only. */
  ref: Ref<HTMLDivElement>;
  lines: readonly Caption[];
  notice: boolean;
  /** A low stage: one line of short texts. */
  short: boolean;
}

/**
 * The captions under the stage. The screen is fitted above them, so nothing that appears there may move the drawing:
 * a high stage keeps the height of the longest they can be, a low one says them in one line.
 */
export default function StageCaptions({ ref, lines, notice, short }: StageCaptionsProps) {
  return (
    <>
      {/* Also measured on a low stage: a height that comes late after the switch would move the drawing twice */}
      <div ref={ref} className="pointer-events-none absolute inset-x-6 bottom-14 grid grid-cols-1 text-center">
        {TALLEST.map((stack, i) => (
          <CaptionStack key={i} {...stack} className="invisible [grid-area:1/1]" />
        ))}
        {!short && (
          <CaptionStack lines={lines.map((line) => line.full)} notice={notice} className="self-end [grid-area:1/1]" />
        )}
      </div>
      {short && (
        <div className="pointer-events-none absolute inset-x-6 bottom-14 flex h-6 items-center justify-center">
          <CaptionLine lines={lines} notice={notice} />
        </div>
      )}
    </>
  );
}
