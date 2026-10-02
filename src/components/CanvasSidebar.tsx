import { useMemo, useState } from 'react';
import { Download, Layers, Monitor, Plus, Trash2, Wand2 } from 'lucide-react';
import {
  getBounds,
  getCanvasResolution,
  getItemRects,
  getOffsetLabel,
  getPositionForOffset,
} from '../lib/canvasCalc';
import { formatResolution } from '../lib/calc';
import { PATTERN_DRAG_TYPE } from '../lib/dnd';
import { downloadCanvasPng } from '../lib/exportCanvas';
import { THEMES } from '../lib/themes';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import OffsetInputs from './OffsetInputs';
import TextField from './TextField';

const sectionTitle = 'text-xs font-semibold uppercase tracking-wider text-gray-400';
const secondaryButton =
  'flex items-center justify-center gap-2 rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm font-medium text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-gray-700';

export default function CanvasSidebar() {
  const { patterns } = usePatterns();
  const {
    canvases,
    activeCanvas,
    selectedItemId,
    addCanvas,
    removeCanvas,
    renameCanvas,
    selectCanvas,
    addItem,
    moveItem,
    removeItem,
    applyOffsets,
  } = useCanvases();

  const [transparent, setTransparent] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const itemRects = useMemo(() => getItemRects(activeCanvas.items, patterns), [activeCanvas.items, patterns]);
  const bounds = useMemo(() => getBounds(itemRects.map((r) => r.rect)), [itemRects]);
  const resolution = getCanvasResolution(bounds);
  const onCanvas = new Set(activeCanvas.items.map((i) => i.patternId));

  const selected = itemRects.find((r) => r.item.id === selectedItemId);
  const selectedPattern = selected ? patterns.find((p) => p.id === selected.item.patternId) : undefined;

  const handleExport = async () => {
    setExportError(null);
    setExporting(true);
    try {
      await downloadCanvasPng(activeCanvas, patterns, { transparent });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-gray-800 bg-gray-950 p-4">
      <section className="flex flex-col gap-3">
        <h2 className={sectionTitle}>Canvases</h2>
        <button
          type="button"
          onClick={addCanvas}
          className="flex items-center justify-center gap-2 rounded-md bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          <Plus size={16} aria-hidden />
          New canvas
        </button>
        <ul className="flex flex-col gap-1.5">
          {canvases.map((c) => {
            const active = c.id === activeCanvas.id;
            return (
              <li
                key={c.id}
                className={`flex items-center gap-1 rounded-md border pr-1 ${
                  active ? 'border-sky-500 bg-sky-500/10' : 'border-gray-800 bg-gray-900 hover:border-gray-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectCanvas(c.id)}
                  aria-current={active ? 'true' : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  <Layers size={16} className="shrink-0 text-gray-400" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-100">{c.name || 'Untitled'}</span>
                    <span className="block text-xs text-gray-400">{c.items.length} screen(s)</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removeCanvas(c.id)}
                  disabled={canvases.length <= 1}
                  aria-label={`Delete canvas ${c.name}`}
                  title={canvases.length > 1 ? 'Delete canvas' : 'The last canvas cannot be deleted'}
                  className="rounded p-1.5 text-gray-400 hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                >
                  <Trash2 size={15} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        <TextField label="Canvas name" value={activeCanvas.name} onChange={(name) => renameCanvas(activeCanvas.id, name)} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={sectionTitle}>Screens</h2>
        <ul className="flex flex-col gap-1.5">
          {patterns.map((p) => {
            const placed = onCanvas.has(p.id);
            return (
              <li
                key={p.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(PATTERN_DRAG_TYPE, p.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                className="flex cursor-grab items-center gap-2 rounded-md border border-gray-800 bg-gray-900 px-2 py-2 hover:border-gray-600 active:cursor-grabbing"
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
                <button
                  type="button"
                  onClick={() => addItem(p.id)}
                  disabled={placed}
                  aria-label={placed ? `${p.screenName} is on the canvas` : `Add ${p.screenName} to canvas`}
                  title={placed ? 'Already on this canvas' : 'Add to canvas'}
                  className="flex items-center gap-1 rounded bg-gray-800 px-2 py-1 text-xs text-gray-100 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-gray-800"
                >
                  <Plus size={13} aria-hidden />
                  {placed ? 'Added' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-gray-500">Drag a screen onto the canvas or press “Add”.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={sectionTitle}>Info</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-gray-800 bg-gray-900 p-3 text-sm">
          <dt className="text-gray-400">Total Resolution</dt>
          <dd className="text-right font-medium text-gray-100">
            {resolution.width} x {resolution.height} px
          </dd>
          <dt className="text-gray-400">Screens</dt>
          <dd className="text-right font-medium text-gray-100">{itemRects.length}</dd>
          {selected && bounds && selectedPattern && (
            <>
              <dt className="text-gray-400">Selected</dt>
              <dd className="truncate text-right font-medium text-sky-300">{selectedPattern.screenName}</dd>
              <dt className="text-gray-400">Offset</dt>
              <dd className="text-right font-medium text-gray-100">{getOffsetLabel(selected.rect, bounds)}</dd>
            </>
          )}
        </dl>
        {selected && bounds && (
          <OffsetInputs
            offsetX={selected.rect.x - bounds.minX}
            offsetY={selected.rect.y - bounds.minY}
            onChange={(x, y) => {
              const p = getPositionForOffset(bounds, x, y);
              moveItem(selected.item.id, p.x, p.y);
            }}
          />
        )}
        <button
          type="button"
          onClick={() => selected && removeItem(selected.item.id)}
          disabled={!selected}
          className={secondaryButton}
        >
          <Trash2 size={16} aria-hidden />
          Remove selected from canvas
        </button>
        <button
          type="button"
          onClick={applyOffsets}
          disabled={itemRects.length === 0}
          title="Write the computed TL:x,y offsets into the screens' settings so they appear in exported PNGs"
          className={secondaryButton}
        >
          <Wand2 size={16} aria-hidden />
          Apply offsets to screens
        </button>
      </section>

      <section className="flex flex-col gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-400">
          <input
            type="checkbox"
            checked={transparent}
            onChange={(e) => setTransparent(e.target.checked)}
            className="h-3.5 w-3.5 accent-sky-500"
          />
          Transparent background
        </label>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || itemRects.length === 0}
          className="flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-50"
        >
          <Download size={16} aria-hidden />
          {exporting ? 'Rendering…' : 'Export canvas image (PNG)'}
        </button>
        {exportError && (
          <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
            {exportError}
          </p>
        )}
      </section>
    </aside>
  );
}
