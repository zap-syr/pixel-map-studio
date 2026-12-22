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
  /** Zoom of the viewport in percent; left out when there is nothing to zoom. */
  zoomPercent?: number;
  shortcutsTitle: string;
  shortcuts: ReadonlyArray<ShortcutRow>;
  /** Extra classes for the bar (the Screens view lets it bleed over the padding of its stage). */
  className?: string;
}

/**
 * One-line status bar under a viewport (28 px): metrics on the left, then notices and the hint, zoom percent and
 * the "?" shortcuts popover on the right. The same component serves the Screens preview and the Canvas.
 * Everything is one line with tabular numbers; the middle part shrinks first and truncates.
 */
export default function ViewportStatusBar({
  metrics,
  notices = [],
  hint,
  zoomPercent,
  shortcutsTitle,
  shortcuts,
  className = '',
}: ViewportStatusBarProps) {
  return (
    <div
      className={`box-content flex h-7 shrink-0 items-center gap-3 border-t border-line bg-panel px-pad text-caption text-fg-muted tabular ${className}`}
    >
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

      <div className="flex min-w-0 flex-1 items-center gap-3">
        {notices.map((notice) => (
          <Tooltip key={notice.id} content={notice.details} className="min-w-0 shrink">
            <span tabIndex={0} className="inline-flex min-w-0 items-center gap-1.5 rounded-chip text-warning">
              <TriangleAlert size={14} aria-hidden className="shrink-0" />
              <span className="truncate">{notice.text}</span>
            </span>
          </Tooltip>
        ))}
        {hint && <span className="min-w-0 flex-1 truncate text-fg-subtle">{hint}</span>}
      </div>

      {zoomPercent !== undefined && <span className="w-16 shrink-0 text-right whitespace-nowrap">Zoom {zoomPercent}%</span>}
      <ShortcutsPopover title={shortcutsTitle} rows={shortcuts} />
    </div>
  );
}
