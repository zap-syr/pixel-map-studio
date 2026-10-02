import PatternCanvas from './components/PatternCanvas';
import { PatternsProvider } from './store/PatternsProvider';
import { usePatterns } from './store/usePatterns';

function Workspace() {
  const { activePattern } = usePatterns();
  return (
    <main className="h-full p-4">
      <PatternCanvas config={activePattern} />
    </main>
  );
}

export default function App() {
  return (
    <PatternsProvider>
      <Workspace />
    </PatternsProvider>
  );
}
