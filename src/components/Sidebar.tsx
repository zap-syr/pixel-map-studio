import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadPatternPng } from '../lib/exportPng';
import { usePatterns } from '../store/usePatterns';
import PatternForm from './PatternForm';
import PatternList from './PatternList';
import SummaryInfo from './SummaryInfo';

export default function Sidebar() {
  const { activePattern } = usePatterns();
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleDownload = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await downloadPatternPng(activePattern);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-gray-800 bg-gray-950 p-4">
      <header>
        <h1 className="text-lg font-semibold text-gray-50">PixelMap Studio</h1>
        <p className="text-xs text-gray-500">LED screen test pattern generator</p>
      </header>

      <PatternList />

      {/* Re-mount the form (and its input drafts) when another screen is selected */}
      <PatternForm key={activePattern.id} />

      <SummaryInfo pattern={activePattern} />

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={handleDownload}
          disabled={exporting}
          className="flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60"
        >
          <Download size={16} aria-hidden />
          {exporting ? 'Rendering…' : 'Download PNG (Hi-Res)'}
        </button>
        {exportError && (
          <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
            {exportError}
          </p>
        )}
      </div>
    </aside>
  );
}
