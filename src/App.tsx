import { Suspense, useEffect } from 'react';
import AutosaveWarning from './components/AutosaveWarning';
import EditController from './components/EditController';
import PatternCanvas from './components/PatternCanvas';
import ReplaceFilesDialog from './components/ReplaceFilesDialog';
import SettingsHost from './components/SettingsHost';
import Sidebar from './components/Sidebar';
import SidebarFrame, { WORKSPACE_PANEL_ID } from './components/SidebarFrame';
import TopBar from './components/TopBar';
import UndoToast from './components/UndoToast';
import type { DomainId } from './lib/domains';
import { lazyWithPreload } from './lib/lazyWithPreload';
import { CablingUiProvider } from './store/CablingUiProvider';
import { CanvasUiProvider } from './store/CanvasUiProvider';
import { OutputsUiProvider } from './store/OutputsUiProvider';
import { setPlace, usePlace } from './store/placeStore';
import { ProjectProvider } from './store/ProjectProvider';
import { ProjectorsUiProvider } from './store/ProjectorsUiProvider';
import { ScreensUiProvider } from './store/ScreensUiProvider';
import { SurfacesUiProvider } from './store/SurfacesUiProvider';
import { usePatterns } from './store/usePatterns';
import type { AppMode, ProjectionView } from './types/app';

// Konva and the projection code stay out of the initial bundle
const CanvasSidebar = lazyWithPreload(() => import('./components/CanvasSidebar'));
const InteractiveCanvas = lazyWithPreload(() => import('./components/InteractiveCanvas'));
const CablingSidebar = lazyWithPreload(() => import('./components/cabling/CablingSidebar'));
const CablingViewport = lazyWithPreload(() => import('./components/cabling/CablingViewport'));
const OutputsSidebar = lazyWithPreload(() => import('./components/outputs/OutputsSidebar'));
const OutputsStage = lazyWithPreload(() => import('./components/outputs/OutputsStage'));
const ProjectionSidebar = lazyWithPreload(() => import('./components/projection/ProjectionSidebar'));
const ProjectionStage = lazyWithPreload(() => import('./components/projection/ProjectionStage'));

/** Loads the other views while the app is idle, so that their first opening does not flash a loading line. */
function preloadViews() {
  for (const view of [
    CanvasSidebar,
    InteractiveCanvas,
    CablingSidebar,
    CablingViewport,
    OutputsSidebar,
    OutputsStage,
    ProjectionSidebar,
    ProjectionStage,
  ]) {
    // A failed load is reported when the view is opened
    view.preload().catch(() => {});
  }
}

const loading = <p className="p-pad text-body text-fg-muted">Loading canvas...</p>;
const loadingCabling = <p className="p-pad text-body text-fg-muted">Loading cabling...</p>;
const loadingOutputs = <p className="p-pad text-body text-fg-muted">Loading outputs...</p>;
const loadingSurfaces = <p className="p-pad text-body text-fg-muted">Loading surfaces...</p>;

function GeneratorPreview() {
  const { activePattern } = usePatterns();
  return <PatternCanvas config={activePattern} />;
}

function Workspace() {
  // Each domain keeps its view while the other one is shown
  const { domain, mode, projectionView } = usePlace();
  const setDomain = (next: DomainId) => setPlace({ domain: next });
  const setMode = (next: AppMode) => setPlace({ mode: next });
  const setProjectionView = (next: ProjectionView) => setPlace({ projectionView: next });
  const projection = domain === 'projection';
  const generator = !projection && mode === 'generator';
  const ledView = { generator: 'Screens', canvas: 'Canvas', cabling: 'Cabling', outputs: 'Outputs' }[mode];

  useEffect(() => {
    // Safari has no idle callback
    if (!window.requestIdleCallback) {
      const timer = window.setTimeout(preloadViews, 1000);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(preloadViews);
    return () => window.cancelIdleCallback(idle);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <TopBar domain={domain} onDomainChange={setDomain} />
      <div
        id={WORKSPACE_PANEL_ID}
        role="tabpanel"
        aria-label={projection ? (projectionView === 'surfaces' ? 'Surfaces' : 'Projectors') : ledView}
        className="flex min-h-0 flex-1"
      >
        <SidebarFrame
          domain={domain}
          view={projection ? projectionView : mode}
          onViewChange={(view) => {
            if (view === 'surfaces' || view === 'projectors') setProjectionView(view);
            else setMode(view);
          }}
        >
          {projection ? (
            <Suspense fallback={loadingSurfaces}>
              <ProjectionSidebar view={projectionView} onViewChange={setProjectionView} />
            </Suspense>
          ) : generator ? (
            <Sidebar />
          ) : mode === 'cabling' ? (
            <Suspense fallback={loadingCabling}>
              <CablingSidebar />
            </Suspense>
          ) : mode === 'outputs' ? (
            <Suspense fallback={loadingOutputs}>
              <OutputsSidebar />
            </Suspense>
          ) : (
            <Suspense fallback={loading}>
              <CanvasSidebar />
            </Suspense>
          )}
        </SidebarFrame>
        {/* Clipped, and the same for every view: a view that is too large for a moment never gives the page scrollbars */}
        <main className="relative min-w-0 flex-1 overflow-clip">
          {projection ? (
            <Suspense fallback={null}>
              <ProjectionStage view={projectionView} />
            </Suspense>
          ) : generator ? (
            <GeneratorPreview />
          ) : mode === 'cabling' ? (
            <Suspense fallback={null}>
              <CablingViewport />
            </Suspense>
          ) : mode === 'outputs' ? (
            <Suspense fallback={null}>
              <OutputsStage />
            </Suspense>
          ) : (
            <Suspense fallback={null}>
              <InteractiveCanvas />
            </Suspense>
          )}
          <UndoToast />
          <EditController />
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
              <OutputsUiProvider>
                <CablingUiProvider>
                  <Workspace />
                </CablingUiProvider>
              </OutputsUiProvider>
            </ProjectorsUiProvider>
          </SurfacesUiProvider>
        </CanvasUiProvider>
      </ScreensUiProvider>
      <AutosaveWarning />
      <SettingsHost />
      <ReplaceFilesDialog />
    </ProjectProvider>
  );
}
