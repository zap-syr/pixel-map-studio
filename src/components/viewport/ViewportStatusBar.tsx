import { Info, TriangleAlert } from 'lucide-react';
import type { StatusMetric } from '../../types/app';
import Tooltip from '../ui/Tooltip';
import ShortcutsPopover, { type ShortcutRow } from './ShortcutsPopover';

/** A warning that sits in the status bar as a chip; the full text is in its tooltip. */
export interface StatusNotice {
  id: string;
  /** Short text of the chip. */
  text: string;
  /** Longer explanation, shown in the tooltip. */
  details: string;
  /** Warning unless said otherwise. */
  tone?: 'warning' | 'error' | 'note';
  /** Makes the chip a button. */
  onClick?: () => void;
  /** A short chip, such as a count, that is never cut. */
  keep?: boolean;
}

const TONE_CLASS = { warning: 'text-warning', error: 'text-danger', note: 'text-fg-muted' } as const;

interface ViewportStatusBarProps {
  /** Facts about the content, shown on the left and separated by "|" (for example `3072 x 1536 px`). */
  metrics: ReadonlyArray<StatusMetric>;
  /** How many of the first metrics stay whole while any later one has room to give (default: 1, never cut). */
  keptMetrics?: number;
  /** Warnings as chips next to the metrics. */
  notices?: ReadonlyArray<StatusNotice>;
  /** A one-line hint for the gesture in progress; the line is always reserved, so a hint never moves anything. */
  hint?: string;
  /** Warnings matter more than the rest: in a narrow bar the hint goes first, then the metrics, kept notices never. */
  noticesFirst?: boolean;
  shortcutsTitle: string;
  shortcuts: ReadonlyArray<ShortcutRow>;
}

/** Shrink factors of the metrics after the first: a higher level gives way first. */
const METRIC_SHRINK = ['shrink', 'shrink-[100000]', 'shrink-[10000000000]'];

/**
 * One-line status bar under a viewport (28 px): metrics on the left, then notices and the hint, the "?" shortcuts
 * popover on the right. It is the only place for the summary of a screen or canvas: the zoom percent is in the zoom
 * toolbar and the selection in the sidebar. The same component serves the Screens preview and the Canvas.
 * Everything is one line with tabular numbers; in a narrow bar chips and later metrics truncate, the first
 * metric stays complete and the hint keeps its reserved minimum width.
 */
export default function ViewportStatusBar({
  metrics,
  keptMetrics = 1,
  notices = [],
  hint,
  noticesFirst,
  shortcutsTitle,
  shortcuts,
}: ViewportStatusBarProps) {
  return (
    <div className="box-border flex h-7 shrink-0 items-center gap-3 border-t border-line bg-panel px-pad text-caption text-fg-muted tabular">
      {/*
        The only part that shrinks when the bar is narrow, so the hint never moves anything when it appears.
        Inside it the notices give way first (down to their icons, a note before the others, a kept one not at
        all), then the metrics from the last one, the kept ones after all others; the first metric is never cut. The
        shrink factors are so far apart that a later part keeps every fraction of a pixel (which would already show an
        ellipsis) until the one before it has nothing left to give.
      */}
      <div className="flex min-w-0 shrink items-center">
        <div className="contents">
          {metrics.map((metric, i) => {
            const { text, tooltip } = typeof metric === 'string' ? { text: metric, tooltip: undefined } : metric;
            // The kept ones share the lowest level, below all the others: they are cut only where nothing else is
            // left to give and the chips would otherwise lie on the help button
            const level = i < keptMetrics ? 0 : i - keptMetrics + (keptMetrics > 1 ? 1 : 0);
            const size = i === 0 ? 'shrink-0 whitespace-nowrap' : `min-w-0 ${METRIC_SHRINK[level] ?? 'shrink'}`;
            const separator = i > 0 && (
              <span aria-hidden className="px-1.5 text-fg-disabled">
                |
              </span>
            );
            return tooltip === undefined ? (
              <span key={text} className={`${size} truncate ${i === 0 ? 'text-fg' : ''}`}>
                {separator}
                {text}
              </span>
            ) : (
              // The separator stays outside what takes the focus, so the ring does not reach the fact before
              <span key={text} className={`flex ${size}`}>
                <span className="min-w-0 overflow-hidden">{separator}</span>
                <Tooltip content={tooltip} className="min-w-0 shrink-[100000]">
                  <span tabIndex={0} className="min-w-0 truncate rounded-chip">
                    {text}
                  </span>
                </Tooltip>
              </span>
            );
          })}
        </div>

        {notices.length > 0 && (
          <div
            // Chips that come first are set closer, so that the facts before them stay whole at 1024 px
            className={`-my-0.5 -mr-0.5 flex min-w-0 overflow-hidden p-0.5 ${
              noticesFirst ? 'ml-1.5 shrink-0 gap-1.5' : 'ml-2.5 shrink-[10000000000] gap-3'
            }`}
          >
            {notices.map((notice) => {
              const tone = notice.tone ?? 'warning';
              const Icon = tone === 'note' ? Info : TriangleAlert;
              const chipClass = `flex w-full min-w-0 items-center gap-1.5 rounded-chip ${TONE_CLASS[tone]}`;
              const content = (
                <>
                  <Icon size={14} aria-hidden className="shrink-0" />
                  <span className="truncate">{notice.text}</span>
                </>
              );
              return (
                <Tooltip
                  key={notice.id}
                  content={`${notice.text}. ${notice.details}`}
                  className={notice.keep ? 'shrink-0' : `min-w-3.5 ${tone === 'note' ? 'shrink-[100000]' : ''}`}
                >
                  {notice.onClick ? (
                    <button type="button" onClick={notice.onClick} className={`${chipClass} cursor-pointer hover:underline`}>
                      {content}
                    </button>
                  ) : (
                    <span tabIndex={0} className={chipClass}>
                      {content}
                    </span>
                  )}
                </Tooltip>
              );
            })}
          </div>
        )}
      </div>
      {/* Always rendered with a minimum width: the space for the hint is reserved, so showing it moves nothing */}
      {/* Where the chips come first, the gap before the hint is part of it: a hint with no room costs one gap, not two */}
      <Tooltip content={hint ?? ''} onlyWhenTruncated className={`flex-1 ${noticesFirst ? '-ml-3 min-w-0' : 'min-w-24'}`}>
        <span className={`w-full min-w-0 truncate text-fg-subtle ${noticesFirst ? 'pl-3' : ''}`}>{hint}</span>
      </Tooltip>

      <ShortcutsPopover title={shortcutsTitle} rows={shortcuts} />
    </div>
  );
}
