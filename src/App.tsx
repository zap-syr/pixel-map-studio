import { lazy, Suspense, useState } from 'react';
import PatternCanvas from './components/PatternCanvas';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import { ProjectProvider } from './store/ProjectProvider';
import { usePatterns } from './store/usePatterns';
import type { AppMode } from './types/app';

// Konva is only downloaded when the Interactive Canvas tab is opened
const CanvasMode = lazy(() => import('./components/CanvasMode'));

function GeneratorMode() {
  const { activePattern } = usePatterns();

  return (
    <div className="flex min-h-0 flex-1">
      <Sidebar />
      <main className="min-w-0 flex-1 bg-gray-900/40 p-4">
        <PatternCanvas config={activePattern} />
      </main>
    </div>
  );
}

function Workspace() {
  const [mode, setMode] = useState<AppMode>('generator');

  return (
    <div className="flex h-full flex-col">
      <TopBar mode={mode} onModeChange={setMode} />
      {mode === 'generator' ? (
        <GeneratorMode />
      ) : (
        <Suspense fallback={<p className="p-6 text-sm text-gray-400">Loading canvas...</p>}>
          <CanvasMode />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ProjectProvider>
      <Workspace />
    </ProjectProvider>
  );
}
