import { lazy, Suspense, useState } from 'react';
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
      {open && (
        <Suspense fallback={null}>
          <PdfExportModal domain={domain} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
