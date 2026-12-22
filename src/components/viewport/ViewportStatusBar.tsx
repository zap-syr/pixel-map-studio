import { Fragment } from 'react';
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

/**
 * One-line status bar under a viewport (28 px): metrics on the left, then notices and the hint, the "?" shortcuts
 * popover on the right. It is the only place for the summary of a screen or canvas: the zoom percent is in the zoom
 * toolbar and the selection in the sidebar. The same component serves the Screens preview and the Canvas.
 * Everything is one line with tabular numbers; the metrics shrink first and truncate, chips keep their width and
 * the hint has a reserved minimum width.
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
      {/* The only part that shrinks when the bar is narrow, so chips and the hint never move when the hint appears */}
      <p className="min-w-0 shrink truncate whitespace-nowrap">
        {metrics.map((metric, i) => (
          <Fragment key={metric}>
            {i > 0 && (
              <span aria-hidden className="px-1.5 text-fg-disabled">
                |
              </span>
            )}
            <span className={i === 0 ? 'text-fg' : undefined}>{metric}</span>
          </Fragment>
        ))}
      </p>

      {/* Gives way only when the metrics have nothing left to give, so the "?" button is never pushed out */}
      {notices.length > 0 && (
        <div className="-m-0.5 flex min-w-0 shrink-[0.001] gap-3 overflow-hidden p-0.5">
          {notices.map((notice) => (
            <Tooltip key={notice.id} content={notice.details} className="shrink-0">
              <span tabIndex={0} className="inline-flex items-center gap-1.5 rounded-chip whitespace-nowrap text-warning">
                <TriangleAlert size={14} aria-hidden className="shrink-0" />
                {notice.text}
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      {/* Always rendered with a minimum width: the space for the hint is reserved, so showing it moves nothing */}
      <Tooltip content={hint ?? ''} onlyWhenTruncated className="min-w-24 flex-1">
        <span className="w-full min-w-0 truncate text-fg-subtle">{hint}</span>
      </Tooltip>

      <ShortcutsPopover title={shortcutsTitle} rows={shortcuts} />
    </div>
  );
}
