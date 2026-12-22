import { Download } from 'lucide-react';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Tooltip from '../ui/Tooltip';

interface CanvasFooterProps {
  resolution: { width: number; height: number };
  screenCount: number;
  transparent: boolean;
  onTransparentChange: (transparent: boolean) => void;
  onExport: () => void;
  /** True while any canvas export runs (this one or the batch). */
  busy: boolean;
  /** The single export is the one running (shows the spinner on the button). */
  rendering: boolean;
  /** Error of the last export (progress is shown on the buttons, not here). */
  error: string | null;
}

/** Footer (outside the scrolling column): compact summary, transparent background option and the primary export button. */
export default function CanvasFooter({
  resolution,
  screenCount,
  transparent,
  onTransparentChange,
  onExport,
  busy,
  rendering,
  error,
}: CanvasFooterProps) {
  // Multi-line (batch) errors are folded into one line; the full text is in the tooltip
  const errorText = error?.replace(/\s*\n\s*/g, ' ');

  return (
    <div className="flex shrink-0 flex-col gap-field border-t border-line bg-panel p-pad short:gap-1.5 short:py-2">
      {/* In short windows each label sits beside its value, in shorter words, so the summary takes one line */}
      <dl className="flex items-end justify-between gap-3">
        <div className="min-w-0 short:flex short:items-baseline short:gap-1.5">
          <dt className="text-caption text-fg-muted short:shrink-0">
            Total<span className="short:sr-only"> resolution</span>
          </dt>
          <dd className="truncate text-title font-semibold text-fg tabular">
            {resolution.width} x {resolution.height} px
          </dd>
        </div>
        <div className="shrink-0 text-right short:flex short:items-baseline short:gap-1.5">
          <dt className="text-caption text-fg-muted">
            Screens<span className="short:sr-only"> placed</span>
          </dt>
          <dd className="text-title font-semibold text-fg tabular">{screenCount}</dd>
        </div>
      </dl>

      <Checkbox checked={transparent} onChange={onTransparentChange}>
        Transparent background
      </Checkbox>

      <div className="flex flex-col gap-1">
        <Button variant="primary" size="lg" icon={<Download size={16} aria-hidden />} loading={rendering} disabled={busy || screenCount === 0} onClick={onExport}>
          Export PNG
        </Button>
        {/* Exactly one line is reserved (truncated if longer), so an error never moves anything */}
        <Tooltip content={errorText ?? ''} onlyWhenTruncated className="w-full min-w-0">
          <span role="alert" className="block h-4 w-full truncate text-caption text-danger">
            {errorText}
          </span>
        </Tooltip>
      </div>
    </div>
  );
}
