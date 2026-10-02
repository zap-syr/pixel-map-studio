import { Copy, Monitor, Plus, Trash2 } from 'lucide-react';
import { formatResolution } from '../lib/calc';
import { THEMES } from '../lib/themes';
import { usePatterns } from '../store/usePatterns';

interface PatternListProps {
  /** Ids of screens checked for batch export. */
  checkedIds: ReadonlySet<string>;
  onToggleChecked: (id: string) => void;
  onToggleAllChecked: () => void;
}

export default function PatternList({ checkedIds, onToggleChecked, onToggleAllChecked }: PatternListProps) {
  const { patterns, activePattern, addPattern, duplicatePattern, removePattern, selectPattern } = usePatterns();
  const canRemove = patterns.length > 1;
  const allChecked = patterns.length > 0 && patterns.every((p) => checkedIds.has(p.id));

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Screens</h2>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-400">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={onToggleAllChecked}
            className="h-3.5 w-3.5 accent-sky-500"
          />
          Select all
        </label>
      </div>

      <button
        type="button"
        onClick={addPattern}
        className="flex items-center justify-center gap-2 rounded-md bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
      >
        <Plus size={16} aria-hidden />
        Add screen
      </button>

      <ul className="flex flex-col gap-1.5">
        {patterns.map((p) => {
          const active = p.id === activePattern.id;
          return (
            <li
              key={p.id}
              className={`flex items-center gap-1 rounded-md border pr-1 ${
                active ? 'border-sky-500 bg-sky-500/10' : 'border-gray-800 bg-gray-900 hover:border-gray-600'
              }`}
            >
              <input
                type="checkbox"
                checked={checkedIds.has(p.id)}
                onChange={() => onToggleChecked(p.id)}
                aria-label={`Select ${p.screenName} for export`}
                className="ml-2 h-3.5 w-3.5 shrink-0 accent-sky-500"
              />
              <button
                type="button"
                onClick={() => selectPattern(p.id)}
                aria-current={active ? 'true' : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                <Monitor size={16} className="shrink-0 text-gray-400" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-100">{p.screenName || 'Untitled'}</span>
                  <span className="block text-xs text-gray-400">{formatResolution(p).replace('x', ' x ')} px</span>
                </span>
                <span
                  className="h-4 w-4 shrink-0 rounded-sm border border-white/20"
                  style={{ backgroundColor: THEMES[p.colorTheme].main }}
                  title={`${THEMES[p.colorTheme].label} theme`}
                />
              </button>
              <button
                type="button"
                onClick={() => duplicatePattern(p.id)}
                aria-label={`Duplicate ${p.screenName}`}
                title="Duplicate"
                className="rounded p-1.5 text-gray-400 hover:bg-gray-700 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                <Copy size={15} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => removePattern(p.id)}
                disabled={!canRemove}
                aria-label={`Delete ${p.screenName}`}
                title={canRemove ? 'Delete' : 'The last screen cannot be deleted'}
                className="rounded p-1.5 text-gray-400 hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
              >
                <Trash2 size={15} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
