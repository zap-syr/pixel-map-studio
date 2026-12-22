import { lazy, Suspense, useState } from 'react';
import AutosaveWarning from './components/AutosaveWarning';
import PatternCanvas from './components/PatternCanvas';
import Sidebar from './components/Sidebar';
import SidebarFrame, { WORKSPACE_PANEL_ID } from './components/SidebarFrame';
import TopBar from './components/TopBar';
import UndoToast from './components/UndoToast';
import { DEFAULT_DOMAIN, type DomainId } from './lib/domains';
import { CanvasUiProvider } from './store/CanvasUiProvider';
import { ProjectProvider } from './store/ProjectProvider';
import { ScreensUiProvider } from './store/ScreensUiProvider';
import { usePatterns } from './store/usePatterns';
import type { AppMode } from './types/app';

// Konva is only downloaded when the Canvas view is opened
const CanvasSidebar = lazy(() => import('./components/CanvasSidebar'));
const InteractiveCanvas = lazy(() => import('./components/InteractiveCanvas'));

const loading = <p className="p-pad text-body text-fg-muted">Loading canvas...</p>;

function GeneratorPreview() {
  const { activePattern } = usePatterns();
  return <PatternCanvas config={activePattern} />;
}

function Workspace() {
  const [domain, setDomain] = useState<DomainId>(DEFAULT_DOMAIN);
  const [mode, setMode] = useState<AppMode>('generator');
  const generator = mode === 'generator';

  return (
    <div className="flex h-full flex-col">
      <TopBar domain={domain} onDomainChange={setDomain} />
      <div
        id={WORKSPACE_PANEL_ID}
        role="tabpanel"
        aria-label={generator ? 'Screens' : 'Canvas'}
        className="flex min-h-0 flex-1"
      >
        <SidebarFrame mode={mode} onModeChange={setMode}>
          {generator ? (
            <Sidebar />
          ) : (
            <Suspense fallback={loading}>
              <CanvasSidebar />
            </Suspense>
          )}
        </SidebarFrame>
        <main className={`relative min-w-0 flex-1 ${generator ? 'p-pad' : ''}`}>
          {generator ? (
            <GeneratorPreview />
          ) : (
            <Suspense fallback={null}>
              <InteractiveCanvas />
            </Suspense>
          )}
          <UndoToast />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ProjectProvider>
      {/* Above the workspace so the list selection, the preview zoom and the checked canvases survive a view switch */}
      <ScreensUiProvider>
        <CanvasUiProvider>
          <Workspace />
        </CanvasUiProvider>
      </ScreensUiProvider>
      <AutosaveWarning />
    </ProjectProvider>
  );
}
