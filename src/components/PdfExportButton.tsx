import { lazy, Suspense, useState } from 'react';
import { FileText } from 'lucide-react';

// The dialog (and, on the first export, pdfmake) is only downloaded when it is opened
const PdfExportModal = lazy(() => import('./PdfExportModal'));

/** Top bar button that opens the "Export to PDF" dialog. */
export default function PdfExportButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-md border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
      >
        <FileText size={15} aria-hidden />
        Export PDF
      </button>
      {open && (
        <Suspense fallback={null}>
          <PdfExportModal onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
