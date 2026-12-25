import { lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useViewState, viewStore } from '../store/viewStore';

// Only downloaded when the settings are opened
const SettingsDialog = lazy(() => import('./settings/SettingsDialog'));

/** The settings window, opened by File > Settings..., its key and the app menu of macOS. */
export default function SettingsHost() {
  const { settingsOpen } = useViewState();
  if (!settingsOpen) return null;
  // Outside the title bar, which is the drag region of the desktop app (see index.css)
  return createPortal(
    <Suspense fallback={null}>
      <SettingsDialog onClose={() => viewStore.setSettingsOpen(false)} />
    </Suspense>,
    document.body,
  );
}
