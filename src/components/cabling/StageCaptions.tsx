import type { Ref } from 'react';
import { Info } from 'lucide-react';
import { getReservedCaptions, type CaptionScreen } from '../../lib/cabling/captions';
import { PLANNING_NOTICE, PLANNING_SHORT, REAR_NUMBERS_CAPTION, type Caption } from '../../lib/cabling/text';
import type { EmptyStage } from '../../lib/cabling/view';
import Tooltip from '../ui/Tooltip';

/** The message of a stage without chains; framed, as it may lie over the screen. */
export function EmptyMessage({ title, text }: EmptyStage) {
  return (
    <div className="rounded-control border border-line bg-panel/90 px-4 py-1.5 text-center">
      <p className="text-title font-semibold text-fg">{title}</p>
      <p className="text-body text-fg-muted">{text}</p>
    </div>
  );
}

interface Stack {
  lines: readonly Caption[];
  /** The planning notice of the power side. */
  notice: boolean;
}

function CaptionStack({ lines, notice, className }: Stack & { className: string }) {
  return (
    <div aria-hidden={className === 'invisible' || undefined} className={`flex flex-col items-center gap-1 ${className}`}>
      {lines.map(({ full }) => (
        <p key={full} className="rounded-control-sm bg-app/85 px-2 text-caption text-fg-muted">
          {full}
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
function CaptionLine({ lines, notice }: Stack) {
  if (lines.length === 0 && !notice) return null;
  // The line is cut at its end: the planning notice and the mirrored view go first
  const ordered = [...lines].sort((a, b) => Number(b === REAR_NUMBERS_CAPTION) - Number(a === REAR_NUMBERS_CAPTION));
  const short = [...(notice ? [PLANNING_SHORT] : []), ...ordered.map((line) => line.short)].join(' | ');
  const full = [...(notice ? [PLANNING_NOTICE] : []), ...ordered.map((line) => line.full)].join(' ');
  return (
    <Tooltip content={full} maxWidth={360} className="pointer-events-auto min-w-0">
      <p tabIndex={0} className="flex min-w-0 items-center gap-1.5 rounded-control-sm bg-app/85 px-2 text-caption text-fg-muted">
        <Info size={14} aria-hidden className="shrink-0" />
        <span className="truncate">{short}</span>
      </p>
    </Tooltip>
  );
}

interface StageCaptionsProps extends Stack {
  /** Measures the block of the high stage, whose height depends on the screen and the width of the stage only. */
  ref: Ref<HTMLDivElement>;
  screen: CaptionScreen;
  /** A low stage: one line of short texts. */
  short: boolean;
}

/**
 * The captions under the stage. The screen is fitted above them, so nothing that appears there may move the drawing:
 * a high stage keeps the height of the longest they can be for this screen, a low one says them in one line.
 */
export default function StageCaptions({ ref, screen, lines, notice, short }: StageCaptionsProps) {
  return (
    <>
      {/*
        What is measured is never what is shown. It is measured on a low stage too: a height that comes late after
        the switch would move the drawing twice
      */}
      <div ref={ref} className="pointer-events-none absolute inset-x-6 bottom-14 grid grid-cols-1 text-center">
        {getReservedCaptions(screen).map((stack, i) => (
          <CaptionStack key={i} {...stack} className="invisible [grid-area:1/1]" />
        ))}
      </div>
      <div
        className={`pointer-events-none absolute inset-x-6 bottom-14 text-center ${
          short ? 'flex h-6 items-center justify-center' : ''
        }`}
      >
        {short ? <CaptionLine lines={lines} notice={notice} /> : <CaptionStack lines={lines} notice={notice} className="" />}
      </div>
    </>
  );
}
