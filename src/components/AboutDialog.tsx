import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { APP_INFO } from '../lib/appInfo';
import Button from './ui/Button';
import Dialog from './ui/Dialog';

/** Help > About on Windows and in the browser; macOS has the panel of the system. */
export default function AboutDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // Outside the title bar, which is the drag region of the desktop app (see index.css)
  return createPortal(
    <div className="select-none">
      <Dialog
        title={APP_INFO.name}
        image={<img src={`${import.meta.env.BASE_URL}mark.svg`} alt="" width={64} height={64} className="size-16 shrink-0" />}
        description={
          <>
            <span className="block">Version {APP_INFO.version}</span>
            <span className="block">{APP_INFO.copyright}</span>
            <span className="block">{APP_INFO.license} License</span>
          </>
        }
        onCancel={onClose}
        initialFocusRef={closeRef}
      >
        <div className="flex justify-end">
          <Button ref={closeRef} variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
