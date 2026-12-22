import type { ReactNode } from 'react';
import { Download, X } from 'lucide-react';
import Button from './ui/Button';
import IconButton from './ui/IconButton';

interface ExportFooterProps {
  onExport: () => void;
  /** Shows the spinner on the button. */
  loading: boolean;
  disabled?: boolean;
  /** Progress text of a running export. */
  progress?: string | null;
  /** Error of the last export; replaces the progress and stays until it is dismissed. */
  error: string | null;
  onDismissError: () => void;
  /** Export options above the button. */
  children?: ReactNode;
}

/**
 * Sidebar footer shared by Screens and Canvas: always in view, with the primary export at the very bottom, so
 * the button is at the same place in both views. Nothing goes below the button; progress and errors float above
 * the footer and never move it.
 */
export default function ExportFooter({ onExport, loading, disabled, progress, error, onDismissError, children }: ExportFooterProps) {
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
          <span className="min-w-0 flex-1 whitespace-pre-line">{message}</span>
          {error && <IconButton label="Dismiss" icon={<X size={16} aria-hidden />} onClick={onDismissError} />}
        </div>
      )}
      {children}
      <Button
        variant="primary"
        size="lg"
        icon={<Download size={16} aria-hidden />}
        loading={loading}
        disabled={disabled}
        onClick={onExport}
        className="w-full"
      >
        Export PNG
      </Button>
    </footer>
  );
}
