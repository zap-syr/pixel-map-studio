import { Download } from 'lucide-react';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';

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
  /** Message of the last export: progress text or an error. */
  status: { kind: 'progress' | 'error'; text: string } | null;
}

/** Sticky footer: compact summary, transparent background option and the primary export button. */
export default function CanvasFooter({
  resolution,
  screenCount,
  transparent,
  onTransparentChange,
  onExport,
  busy,
  rendering,
  status,
}: CanvasFooterProps) {
  return (
    <div className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-field border-t border-line bg-panel p-pad">
      <dl className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <dt className="text-caption text-fg-muted">Total resolution</dt>
          <dd className="truncate text-title font-semibold text-fg tabular">
            {resolution.width} x {resolution.height} px
          </dd>
        </div>
        <div className="shrink-0 text-right">
          <dt className="text-caption text-fg-muted">Screens placed</dt>
          <dd className="text-title font-semibold text-fg tabular">{screenCount}</dd>
        </div>
      </dl>

      <Checkbox checked={transparent} onChange={onTransparentChange}>
        Transparent background
      </Checkbox>

      <div className="flex flex-col gap-1">
        <Button variant="primary" size="lg" icon={<Download size={16} aria-hidden />} loading={rendering} disabled={busy || screenCount === 0} onClick={onExport}>
          Export canvas PNG
        </Button>
        {/* One line is always reserved, so a message does not move anything */}
        <p
          role={status?.kind === 'error' ? 'alert' : 'status'}
          className={`min-h-4 whitespace-pre-line text-caption ${status?.kind === 'error' ? 'text-danger' : 'text-fg-muted'}`}
        >
          {status?.text}
        </p>
      </div>
    </div>
  );
}
