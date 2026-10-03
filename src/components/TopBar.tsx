import type { AppMode } from '../types/app';
import ProjectMenu from './ProjectMenu';

interface TopBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
}

const TABS: ReadonlyArray<{ mode: AppMode; label: string }> = [
  { mode: 'generator', label: 'Pattern Generator' },
  { mode: 'canvas', label: 'Interactive Canvas' },
];

export default function TopBar({ mode, onModeChange }: TopBarProps) {
  return (
    <header className="flex shrink-0 items-center gap-6 border-b border-gray-800 bg-gray-950 px-4">
      <div className="py-2">
        <h1 className="text-base font-semibold text-gray-50">PixelMap Studio</h1>
      </div>
      <div role="tablist" aria-label="Application mode" className="flex gap-1">
        {TABS.map((tab) => {
          const active = tab.mode === mode;
          return (
            <button
              key={tab.mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onModeChange(tab.mode)}
              className={`border-b-2 px-3 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-sky-400 ${
                active ? 'border-sky-500 text-sky-300' : 'border-transparent text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <ProjectMenu />
    </header>
  );
}
