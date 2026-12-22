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
import { ProjectorsUiProvider } from './store/ProjectorsUiProvider';
import { ScreensUiProvider } from './store/ScreensUiProvider';
import { SurfacesUiProvider } from './store/SurfacesUiProvider';
import { usePatterns } from './store/usePatterns';
import type { AppMode, ProjectionView } from './types/app';

// Konva is only downloaded when the Canvas view is opened
const CanvasSidebar = lazy(() => import('./components/CanvasSidebar'));
const InteractiveCanvas = lazy(() => import('./components/InteractiveCanvas'));
// The projection code is only downloaded when its domain is opened
const ProjectionSidebar = lazy(() => import('./components/projection/ProjectionSidebar'));
const ProjectionStage = lazy(() => import('./components/projection/ProjectionStage'));

const loading = <p className="p-pad text-body text-fg-muted">Loading canvas...</p>;
const loadingSurfaces = <p className="p-pad text-body text-fg-muted">Loading surfaces...</p>;

function GeneratorPreview() {
  const { activePattern } = usePatterns();
  return <PatternCanvas config={activePattern} />;
}

function Workspace() {
  const [domain, setDomain] = useState<DomainId>(DEFAULT_DOMAIN);
  // Each domain keeps its view while the other one is shown
  const [mode, setMode] = useState<AppMode>('generator');
  const [projectionView, setProjectionView] = useState<ProjectionView>('surfaces');
  const projection = domain === 'projection';
  const generator = !projection && mode === 'generator';

  return (
    <div className="flex h-full flex-col">
      <TopBar domain={domain} onDomainChange={setDomain} />
      <div
        id={WORKSPACE_PANEL_ID}
        role="tabpanel"
        aria-label={
          projection ? (projectionView === 'surfaces' ? 'Surfaces' : 'Projectors') : generator ? 'Screens' : 'Canvas'
        }
        className="flex min-h-0 flex-1"
      >
        <SidebarFrame
          domain={domain}
          view={projection ? projectionView : mode}
          onViewChange={(view) => {
            if (view === 'generator' || view === 'canvas') setMode(view);
            else setProjectionView(view);
          }}
        >
          {projection ? (
            <Suspense fallback={loadingSurfaces}>
              <ProjectionSidebar view={projectionView} onViewChange={setProjectionView} />
            </Suspense>
          ) : generator ? (
            <Sidebar />
          ) : (
            <Suspense fallback={loading}>
              <CanvasSidebar />
            </Suspense>
          )}
        </SidebarFrame>
        <main className={`relative min-w-0 flex-1 ${generator ? 'p-pad' : ''}`}>
          {projection ? (
            <Suspense fallback={null}>
              <ProjectionStage view={projectionView} />
            </Suspense>
          ) : generator ? (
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
          <SurfacesUiProvider>
            <ProjectorsUiProvider>
              <Workspace />
            </ProjectorsUiProvider>
          </SurfacesUiProvider>
        </CanvasUiProvider>
      </ScreensUiProvider>
      <AutosaveWarning />
    </ProjectProvider>
  );
}
