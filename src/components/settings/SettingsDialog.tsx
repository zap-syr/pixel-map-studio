import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { trapTabKey } from '../../lib/domFocus';
import { getDesktop } from '../../lib/platform';
import { hasSaveFailure, subscribeSaveFailures } from '../../lib/saveFailures';
import { viewStore } from '../../store/viewStore';
import IconButton from '../ui/IconButton';
import CablingSettingsSection from './CablingSettingsSection';
import FilesSection from './FilesSection';
import GeneralSection from './GeneralSection';
import NewScreensSection from './NewScreensSection';
import PdfSettingsSection from './PdfSettingsSection';

interface Section {
  id: string;
  label: string;
  body: () => ReactNode;
}

/** The sections of the window as they are listed. A section is one entry here. */
function getSections(): Section[] {
  const desktop = getDesktop();
  return [
    { id: 'general', label: 'General', body: () => <GeneralSection /> },
    { id: 'new-screens', label: 'New screens', body: () => <NewScreensSection /> },
    { id: 'pdf', label: 'PDF', body: () => <PdfSettingsSection /> },
    { id: 'cabling', label: 'Cabling', body: () => <CablingSettingsSection /> },
    // Last, so that leaving it out in a browser moves nothing
    ...(desktop ? [{ id: 'files', label: 'Files', body: () => <FilesSection desktop={desktop} /> }] : []),
  ];
}

/**
 * The settings of the app: a list of sections and one section beside it. Every change is made and stored at once,
 * so there is nothing to confirm; Escape and the close button leave. It is not part of the project.
 */
export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [sections] = useState(getSections);
  // The section asked for, else the first
  const [index, setIndex] = useState(() => {
    const asked = viewStore.getState().settingsSection;
    return Math.max(0, sections.findIndex((entry) => entry.id === asked));
  });
  const section = sections[index]!;
  const unsaved = useSyncExternalStore(subscribeSaveFailures, hasSaveFailure);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // The focus goes back to where the window was opened from, and starts in the window
  useEffect(() => {
    const opener = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // A list or field inside takes its own Escape first
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        close.current();
      } else if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onListKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = sections.length - 1;
    const next =
      e.key === 'ArrowDown'
        ? Math.min(last, index + 1)
        : e.key === 'ArrowUp'
          ? Math.max(0, index - 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setIndex(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="app-modal-layer fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 pb-4 select-none">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="app-no-drag flex h-140 max-h-full w-220 max-w-full flex-col overflow-hidden rounded-panel border border-popover bg-panel shadow-popover outline-none"
      >
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line pr-3 pl-5">
          <h2 id="settings-title" className="text-title font-semibold text-fg">
            Settings
          </h2>
          {/* One place for every section; it is one line either way, so nothing moves */}
          <span role="status" className={`min-w-0 truncate text-caption ${unsaved ? 'text-warning' : 'text-fg-subtle'}`}>
            {unsaved ? 'Not saved: lasts until the app closes.' : 'Saved on this computer, not in the project'}
          </span>
          {/* The margin goes on a wrapper: the button sits inside the span of its tooltip */}
          <span className="ml-auto inline-flex">
            <IconButton label="Close settings" icon={<X size={16} aria-hidden />} className="size-7!" onClick={onClose} />
          </span>
        </header>
        <div className="flex min-h-0 flex-1">
          <div
            role="tablist"
            aria-label="Settings sections"
            aria-orientation="vertical"
            onKeyDown={onListKeyDown}
            className="flex w-50 shrink-0 flex-col gap-0.5 border-r border-line p-2"
          >
            {sections.map((entry, i) => (
              <button
                key={entry.id}
                ref={(node) => {
                  tabRefs.current[i] = node;
                }}
                type="button"
                role="tab"
                aria-selected={i === index}
                tabIndex={i === index ? 0 : -1}
                onClick={() => setIndex(i)}
                className={`relative h-8 shrink-0 cursor-pointer rounded-control pl-3 text-left text-body font-medium ${
                  i === index ? 'bg-selected text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg'
                }`}
              >
                {i === index && <span aria-hidden className="absolute top-1.5 left-0 h-5 w-[3px] rounded-r-full bg-primary" />}
                {entry.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={section.label} key={section.id} className="flex min-w-0 flex-1 flex-col">
            {section.body()}
          </div>
        </div>
      </div>
    </div>
  );
}
