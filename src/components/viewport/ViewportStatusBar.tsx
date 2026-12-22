import { TriangleAlert } from 'lucide-react';
import Tooltip from '../ui/Tooltip';
import ShortcutsPopover, { type ShortcutRow } from './ShortcutsPopover';

/** A warning that sits in the status bar as a chip; the full text is in its tooltip. */
export interface StatusNotice {
  id: string;
  /** Short text of the chip. */
  text: string;
  /** Longer explanation, shown in the tooltip. */
  details: string;
}

interface ViewportStatusBarProps {
  /** Facts about the content, shown on the left and separated by "|" (for example `3072 x 1536 px`). */
  metrics: ReadonlyArray<string>;
  /** Warnings as chips next to the metrics. */
  notices?: ReadonlyArray<StatusNotice>;
  /** A one-line hint for the gesture in progress; the line is always reserved, so a hint never moves anything. */
  hint?: string;
  shortcutsTitle: string;
  shortcuts: ReadonlyArray<ShortcutRow>;
  /** Extra classes for the bar (the Screens view lets it bleed over the padding of its stage). */
  className?: string;
}

/** Shrink factors of the second and third metric: the later one gives way first. */
const METRIC_SHRINK = ['shrink', 'shrink-[100000]'];

/**
 * One-line status bar under a viewport (28 px): metrics on the left, then notices and the hint, the "?" shortcuts
 * popover on the right. It is the only place for the summary of a screen or canvas: the zoom percent is in the zoom
 * toolbar and the selection in the sidebar. The same component serves the Screens preview and the Canvas.
 * Everything is one line with tabular numbers; in a narrow bar chips and later metrics truncate, the first
 * metric stays complete and the hint keeps its reserved minimum width.
 */
export default function ViewportStatusBar({
  metrics,
  notices = [],
  hint,
  shortcutsTitle,
  shortcuts,
  className = '',
}: ViewportStatusBarProps) {
  return (
    <div
      className={`box-border flex h-7 shrink-0 items-center gap-3 border-t border-line bg-panel px-pad text-caption text-fg-muted tabular ${className}`}
    >
      {/*
        The only part that shrinks when the bar is narrow, so the hint never moves anything when it appears.
        Inside it the notices give way first (down to their icons), then the metrics from the last one; the
        first metric is never cut. The shrink factors are so far apart that a later part keeps every fraction of a
        pixel (which would already show an ellipsis) until the one before it has nothing left to give.
      */}
      <div className="flex min-w-0 shrink items-center">
        <p className="contents">
          {metrics.map((metric, i) => (
            <span
              key={metric}
              className={
                i === 0 ? 'shrink-0 whitespace-nowrap text-fg' : `min-w-0 truncate ${METRIC_SHRINK[i - 1] ?? 'shrink'}`
              }
            >
              {i > 0 && (
                <span aria-hidden className="px-1.5 text-fg-disabled">
                  |
                </span>
              )}
              {metric}
            </span>
          ))}
        </p>

        {notices.length > 0 && (
          <div className="-my-0.5 ml-2.5 -mr-0.5 flex min-w-0 shrink-[10000000000] gap-3 overflow-hidden p-0.5">
            {notices.map((notice) => (
              <Tooltip key={notice.id} content={`${notice.text}. ${notice.details}`} className="min-w-3.5">
                <span tabIndex={0} className="flex w-full min-w-0 items-center gap-1.5 rounded-chip text-warning">
                  <TriangleAlert size={14} aria-hidden className="shrink-0" />
                  <span className="truncate">{notice.text}</span>
                </span>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
      {/* Always rendered with a minimum width: the space for the hint is reserved, so showing it moves nothing */}
      <Tooltip content={hint ?? ''} onlyWhenTruncated className="min-w-24 flex-1">
        <span className="w-full min-w-0 truncate text-fg-subtle">{hint}</span>
      </Tooltip>

      <ShortcutsPopover title={shortcutsTitle} rows={shortcuts} />
    </div>
  );
}
