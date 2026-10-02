import PatternCanvas from './components/PatternCanvas';
import Sidebar from './components/Sidebar';
import { PatternsProvider } from './store/PatternsProvider';
import { usePatterns } from './store/usePatterns';

function Workspace() {
  const { activePattern } = usePatterns();

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="min-w-0 flex-1 bg-gray-900/40 p-4">
        <PatternCanvas config={activePattern} />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <PatternsProvider>
      <Workspace />
    </PatternsProvider>
  );
}
