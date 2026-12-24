import { lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import type { DomainId } from '../lib/domains';
import Button from './ui/Button';

// The dialog (and, on the first export, pdfmake) is only downloaded when it is opened
const PdfExportModal = lazy(() => import('./PdfExportModal'));

interface PdfExportButtonProps {
  domain: DomainId;
  /** The dialog is also opened by the File menu. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Top bar button that opens the "Export to PDF" dialog. */
export default function PdfExportButton({ domain, open, onOpenChange }: PdfExportButtonProps) {
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => onOpenChange(true)}>
        Export PDF
      </Button>
      {/* Outside the title bar, which is the drag region of the desktop app (see index.css) */}
      {open &&
        createPortal(
          <Suspense fallback={null}>
            <PdfExportModal domain={domain} onClose={() => onOpenChange(false)} />
          </Suspense>,
          document.body,
        )}
    </>
  );
}
