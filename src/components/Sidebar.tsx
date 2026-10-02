import { useState } from 'react';
import { Download, Files } from 'lucide-react';
import { downloadPatternPng, downloadPatternsPng } from '../lib/exportPng';
import { usePatterns } from '../store/usePatterns';
import type { PatternConfig } from '../types/pattern';
import PatternForm from './PatternForm';
import PatternList from './PatternList';
import SummaryInfo from './SummaryInfo';

export default function Sidebar() {
  const { patterns, activePattern } = usePatterns();
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(new Set());
  const [exportError, setExportError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const exporting = progress !== null;
  // Derived from the live list, so ids of deleted screens are ignored automatically
  const checkedPatterns = patterns.filter((p) => checkedIds.has(p.id));

  const toggleChecked = (id: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAllChecked = () =>
    setCheckedIds(checkedPatterns.length === patterns.length ? new Set() : new Set(patterns.map((p) => p.id)));

  const runExport = async (job: () => Promise<void>) => {
    setExportError(null);
    setProgress('Rendering…');
    try {
      await job();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setProgress(null);
    }
  };

  const downloadMany = (list: readonly PatternConfig[]) =>
    runExport(() =>
      downloadPatternsPng(list, (done, total) =>
        setProgress(done < total ? `Saving ${done + 1} / ${total}…` : 'Done'),
      ),
    );

  const secondaryButton =
    'flex flex-1 items-center justify-center gap-2 rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm font-medium text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-gray-700';

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-gray-800 bg-gray-950 p-4">
      <header>
        <h1 className="text-lg font-semibold text-gray-50">PixelMap Studio</h1>
        <p className="text-xs text-gray-500">LED screen test pattern generator</p>
      </header>

      <PatternList
        checkedIds={checkedIds}
        onToggleChecked={toggleChecked}
        onToggleAllChecked={toggleAllChecked}
      />

      {/* Re-mount the form (and its input drafts) when another screen is selected */}
      <PatternForm key={activePattern.id} />

      <SummaryInfo pattern={activePattern} />

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => runExport(() => downloadPatternPng(activePattern))}
          disabled={exporting}
          className="flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60"
        >
          <Download size={16} aria-hidden />
          Download PNG (Hi-Res)
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => downloadMany(checkedPatterns)}
            disabled={exporting || checkedPatterns.length === 0}
            className={secondaryButton}
          >
            <Files size={16} aria-hidden />
            Selected ({checkedPatterns.length})
          </button>
          <button
            type="button"
            onClick={() => downloadMany(patterns)}
            disabled={exporting}
            className={secondaryButton}
          >
            <Files size={16} aria-hidden />
            All ({patterns.length})
          </button>
        </div>
        <p className="text-xs text-gray-500">Multiple screens are saved as separate PNG files.</p>

        {progress && (
          <p role="status" className="text-xs text-gray-300">
            {progress}
          </p>
        )}
        {exportError && (
          <p
            role="alert"
            className="whitespace-pre-line rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300"
          >
            {exportError}
          </p>
        )}
      </div>
    </aside>
  );
}
