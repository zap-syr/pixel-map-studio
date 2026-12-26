import type { ReactNode } from 'react';
import { Download, X } from 'lucide-react';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';

interface ExportFooterProps {
  /** Says what the button saves; a long name is cut with an ellipsis. */
  label: string;
  onExport: () => void;
  /** Shows the spinner on the button. */
  loading: boolean;
  disabled?: boolean;
  /** Why there is nothing to export; the tooltip of the disabled button. */
  disabledReason?: string;
  /** Progress text of a running export. */
  progress?: string | null;
  /** Error of the last export; replaces the progress and stays until it is dismissed. */
  error: string | null;
  onDismissError: () => void;
  /** Export options above the button. */
  children?: ReactNode;
}

/**
 * Sidebar footer shared by all views: always in view, with the only export button of the sidebar at the very
 * bottom, so it is at the same place everywhere. Nothing goes below the button; progress and errors float above
 * the footer and never move it.
 */
export default function ExportFooter({
  label,
  onExport,
  loading,
  disabled,
  disabledReason,
  progress,
  error,
  onDismissError,
  children,
}: ExportFooterProps) {
  const message = error ?? progress;
  return (
    <footer className="relative flex shrink-0 flex-col gap-2 border-t border-line bg-panel p-pad">
      {message && (
        <div
          role={error ? 'alert' : 'status'}
          className={`absolute inset-x-pad bottom-full mb-2 flex items-start gap-2 rounded-control border py-1.5 pr-1 pl-3 text-caption shadow-popover ${
            error ? 'border-danger/40 bg-(--danger-bg) text-danger' : 'border-popover bg-raised text-fg-muted'
          }`}
        >
          {/* A long list of failures scrolls, so that "Dismiss" stays in the window */}
          <span className="max-h-[min(12rem,40vh)] min-w-0 flex-1 overflow-y-auto break-words whitespace-pre-line">
            {message}
          </span>
          {error && <IconButton label="Dismiss" icon={<X size={16} aria-hidden />} onClick={onDismissError} />}
        </div>
      )}
      {children}
      <Tooltip content={disabledReason ?? label} onlyWhenTruncated={!disabledReason} className="w-full min-w-0">
        {/*
          The icon (or the spinner) is pinned at the left, so it does not move with the length of the label; the
          label is centered in the whole button, its symmetric padding keeps it off the icon.
        */}
        <Button
          variant="primary"
          size="lg"
          icon={<Download size={16} aria-hidden />}
          loading={loading}
          disabled={disabled}
          onClick={onExport}
          // A disabled button gets no pointer events: with a reason the tooltip around it takes them
          className={`w-full min-w-0 [&>span]:min-w-0 [&>svg]:absolute [&>svg]:left-4 ${disabledReason ? 'pointer-events-none' : ''}`}
        >
          <span className="block truncate px-6">{label}</span>
          {disabledReason && <span className="sr-only">{disabledReason}</span>}
        </Button>
      </Tooltip>
    </footer>
  );
}
