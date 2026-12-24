import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DomainId } from '../lib/domains';
import Button from './ui/Button';

// The dialog (and, on the first export, pdfmake) is only downloaded when it is opened
const PdfExportModal = lazy(() => import('./PdfExportModal'));

/** Top bar button that opens the "Export to PDF" dialog. */
export default function PdfExportButton({ domain }: { domain: DomainId }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        Export PDF
      </Button>
      {/* Outside the title bar, which is the drag region of the desktop app (see index.css) */}
      {open &&
        createPortal(
          <Suspense fallback={null}>
            <PdfExportModal domain={domain} onClose={() => setOpen(false)} />
          </Suspense>,
          document.body,
        )}
    </>
  );
}
