import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { Group, Image as KonvaImage, Layer, Line, Rect, Shape, Stage, Text } from 'react-konva';
import { Maximize2, Scan } from 'lucide-react';
import {
  ORIGIN_TARGETS,
  computeSnapToTargets,
  getBounds,
  getCanvasResolution,
  getItemRect,
  getItemRects,
  getItemsInRect,
  getOffsetLabel,
  getPanelLineTargets,
  getPositionForOffset,
  getRectSnapTargets,
  getSelectionBounds,
  mergeSnapTargets,
  type ItemRect,
  type SnapTargets,
} from '../lib/canvasCalc';
import { PATTERN_DRAG_TYPE } from '../lib/dnd';
import { getCornerLabelMetrics } from '../lib/drawPattern';
import { getPatternTexture } from '../lib/patternTexture';
import { useElementSize } from '../hooks/useElementSize';
import { useLogoImagesVersion } from '../hooks/useLogoImagesVersion';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import type { Bounds, Rect as CanvasRect } from '../types/canvas';
import OffsetInputs from './OffsetInputs';

// Only the left button drags screens; the middle button pans the view (handled manually below)
Konva.dragButtons = [0];

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 16;
const WHEEL_STEP = 1.1;
/** Snap distance in screen pixels (converted to canvas units by the current zoom). */
const SNAP_SCREEN_PX = 8;
const FIT_PADDING = 60;
/** Approximate size of the editable caption, used to keep it inside the viewport. */
const CAPTION_EDITOR_WIDTH = 430;
const CAPTION_HEIGHT = 26;

interface View {
  x: number;
  y: number;
  scale: number;
}

interface Guides {
  vertical: number[];
  horizontal: number[];
}

const NO_GUIDES: Guides = { vertical: [], horizontal: [] };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A "nice" grid step (1, 2, 5 x 10^n) so that grid lines stay roughly 40 screen px apart. */
function getGridStep(scale: number): number {
  const raw = 40 / scale;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  const mantissa = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return Math.max(1, mantissa * pow);
}

// Widgets that own their keys (arrows, Delete, Ctrl+A): form controls and the roles of popovers and menus
const OWN_KEYS_SELECTOR =
  '[role="radio"],[role="checkbox"],[role="switch"],[role="tab"],[role="slider"],[role="combobox"],[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[role="dialog"],[role="tooltip"],[aria-modal="true"]';

function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable || target.closest(OWN_KEYS_SELECTOR) !== null;
}

/** Pointer gesture in progress on the empty canvas space. */
type Gesture =
  | { kind: 'pan'; startX: number; startY: number; viewX: number; viewY: number }
  | { kind: 'marquee'; startX: number; startY: number; base: string[] };

/** State of a screen drag; all selected screens move together. */
interface DragState {
  ids: string[];
  /** Position of the dragged screen when the drag started. */
  origin: { x: number; y: number };
  /** Bounding rect of all moved screens when the drag started. */
  groupStart: CanvasRect;
  /** Delta already applied to the store. */
  applied: { dx: number; dy: number };
}

export default function InteractiveCanvas() {
  // Re-render when a custom logo has been decoded, so the textures are rebuilt with it
  useLogoImagesVersion();
  const { patterns } = usePatterns();
  const {
    activeCanvas,
    selectedItemIds,
    addItem,
    moveItems,
    removeItems,
    selectItem,
    setSelection,
    toggleSelection,
    selectAll,
  } = useCanvases();

  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [guides, setGuides] = useState<Guides>(NO_GUIDES);
  const [marquee, setMarquee] = useState<CanvasRect | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const itemRects = useMemo(() => getItemRects(activeCanvas.items, patterns), [activeCanvas.items, patterns]);
  const bounds = useMemo(() => getBounds(itemRects.map((r) => r.rect)), [itemRects]);
  const resolution = getCanvasResolution(bounds);

  const selectedSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedEntries = useMemo(() => itemRects.filter((r) => selectedSet.has(r.item.id)), [itemRects, selectedSet]);
  const selectionBounds = useMemo(() => getSelectionBounds(selectedEntries.map((r) => r.rect)), [selectedEntries]);

  // Latest values for the window-level pointer listeners below
  const latest = useRef({ view, itemRects, setSelection });
  useEffect(() => {
    latest.current = { view, itemRects, setSelection };
  });

  const fitToContent = useCallback(
    (target: Bounds | null) => {
      if (size.width === 0 || size.height === 0) return;
      if (!target) {
        setView({ x: size.width / 2, y: size.height / 2, scale: 1 });
        return;
      }
      const w = target.maxX - target.minX;
      const h = target.maxY - target.minY;
      const scale = clamp(
        Math.min((size.width - FIT_PADDING * 2) / w, (size.height - FIT_PADDING * 2) / h),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      setView({
        scale,
        x: (size.width - w * scale) / 2 - target.minX * scale,
        y: (size.height - h * scale) / 2 - target.minY * scale,
      });
    },
    [size.width, size.height],
  );

  // Fit once when the stage gets its size, and whenever another canvas is opened
  const fittedFor = useRef<string | null>(null);
  useEffect(() => {
    if (size.width === 0 || fittedFor.current === activeCanvas.id) return;
    fittedFor.current = activeCanvas.id;
    fitToContent(bounds);
  }, [activeCanvas.id, size.width, bounds, fitToContent]);

  // Keyboard: Ctrl+A selects all, Esc clears, Delete removes, arrows nudge the selection (Shift = 10 px)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }
      if (selectedItemIds.length === 0) return;
      if (e.key === 'Escape') {
        setSelection([]);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeItems(selectedItemIds);
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const delta: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const d = delta[e.key];
      if (!d) return;
      e.preventDefault();
      moveItems(selectedItemIds, d[0], d[1]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItemIds, selectAll, setSelection, removeItems, moveItems]);

  // Window-level pointer listeners keep panning and the marquee working outside the stage
  useEffect(() => {
    const toWorld = (clientX: number, clientY: number) => {
      const box = containerRef.current?.getBoundingClientRect();
      const v = latest.current.view;
      return { x: (clientX - (box?.left ?? 0) - v.x) / v.scale, y: (clientY - (box?.top ?? 0) - v.y) / v.scale };
    };

    const onMove = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g) return;
      if (g.kind === 'pan') {
        setView((v) => ({ ...v, x: g.viewX + e.clientX - g.startX, y: g.viewY + e.clientY - g.startY }));
        return;
      }
      const p = toWorld(e.clientX, e.clientY);
      const rect = { x: g.startX, y: g.startY, width: p.x - g.startX, height: p.y - g.startY };
      setMarquee(rect);
      const hits = getItemsInRect(latest.current.itemRects, rect);
      latest.current.setSelection([...new Set([...g.base, ...hits])]);
    };

    const onUp = () => {
      if (!gestureRef.current) return;
      gestureRef.current = null;
      setMarquee(null);
      const container = containerRef.current;
      if (container) container.style.cursor = '';
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [containerRef]);

  const handleWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = e.target.getStage();
    const pointer = stage?.getPointerPosition();
    if (!pointer) return;
    const factor = e.evt.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
    setView((v) => {
      const scale = clamp(v.scale * factor, MIN_ZOOM, MAX_ZOOM);
      const worldX = (pointer.x - v.x) / v.scale;
      const worldY = (pointer.y - v.y) / v.scale;
      return { scale, x: pointer.x - worldX * scale, y: pointer.y - worldY * scale };
    });
  };

  /**
   * Lines a dragged screen snaps to: the canvas origin (0, 0), edges and centers of the other
   * screens and every panel division of the other screens. Panel divisions are only used while
   * they are far enough apart on screen, otherwise free movement would be impossible.
   */
  const buildSnapTargets = (excludeItemIds: readonly string[]): SnapTargets => {
    const minPanelSpacing = (SNAP_SCREEN_PX * 2) / view.scale;
    const others = itemRects.filter((r) => !excludeItemIds.includes(r.item.id));
    const parts: SnapTargets[] = [ORIGIN_TARGETS, getRectSnapTargets(others.map((r) => r.rect))];
    for (const { item, rect } of others) {
      const pattern = patterns.find((p) => p.id === item.patternId);
      if (pattern) parts.push(getPanelLineTargets(rect, pattern.panelResX, pattern.panelResY, minPanelSpacing));
    }
    return mergeSnapTargets(...parts);
  };

  /** Mouse down on a screen: plain click selects it (unless already in the selection), Shift/Ctrl toggles it. */
  const handleItemMouseDown = (e: KonvaEventObject<MouseEvent>, itemId: string) => {
    if (e.evt.button !== 0) return; // other buttons bubble to the stage (middle button pans)
    e.cancelBubble = true;
    if (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey) toggleSelection(itemId);
    else if (!selectedSet.has(itemId)) selectItem(itemId);
  };

  /** Starts a drag: the whole selection moves if the dragged screen belongs to it. */
  const handleItemDragStart = (e: KonvaEventObject<DragEvent>, itemId: string) => {
    if (e.target !== e.currentTarget) return;
    const ids = selectedSet.has(itemId) ? selectedItemIds : [itemId];
    if (!selectedSet.has(itemId)) selectItem(itemId);
    const groupStart = getSelectionBounds(itemRects.filter((r) => ids.includes(r.item.id)).map((r) => r.rect));
    if (!groupStart) return;
    dragRef.current = { ids, origin: { x: e.target.x(), y: e.target.y() }, groupStart, applied: { dx: 0, dy: 0 } };
  };

  const handleItemDragMove = (e: KonvaEventObject<DragEvent>) => {
    const node = e.target;
    const drag = dragRef.current;
    if (node !== e.currentTarget || !drag) return;

    // The moving rect is the bounding rect of the whole group
    const moved = {
      ...drag.groupStart,
      x: drag.groupStart.x + node.x() - drag.origin.x,
      y: drag.groupStart.y + node.y() - drag.origin.y,
    };
    // Holding Alt disables snapping
    const snap = e.evt.altKey
      ? { x: moved.x, y: moved.y, verticalGuides: [], horizontalGuides: [] }
      : computeSnapToTargets(moved, buildSnapTargets(drag.ids), SNAP_SCREEN_PX / view.scale);
    const dx = Math.round(snap.x - drag.groupStart.x);
    const dy = Math.round(snap.y - drag.groupStart.y);
    node.position({ x: drag.origin.x + dx, y: drag.origin.y + dy });
    setGuides({ vertical: snap.verticalGuides, horizontal: snap.horizontalGuides });
    moveItems(drag.ids, dx - drag.applied.dx, dy - drag.applied.dy);
    drag.applied = { dx, dy };
  };

  const handleItemDragEnd = (e: KonvaEventObject<DragEvent>) => {
    e.cancelBubble = true;
    dragRef.current = null;
    setGuides(NO_GUIDES);
  };

  // Caption data: a single screen shows its own size, a group shows the bounding rect of the selection
  const singleEntry: ItemRect | undefined = selectedEntries.length === 1 ? selectedEntries[0] : undefined;
  const singlePattern = singleEntry && patterns.find((p) => p.id === singleEntry.item.patternId);
  const captionTitle = singleEntry
    ? singlePattern?.screenName || 'Untitled'
    : `${selectedEntries.length} screens selected`;

  /** Sets the TL offset of the selection (relative to the top-left of the canvas bounds). */
  const setSelectedOffset = (offsetX: number, offsetY: number) => {
    if (!selectionBounds || !bounds || selectedItemIds.length === 0) return;
    const target = getPositionForOffset(bounds, offsetX, offsetY);
    moveItems(selectedItemIds, target.x - selectionBounds.x, target.y - selectionBounds.y);
  };

  const handleStageMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    if (e.evt.button === 1) {
      // Middle button: pan the view
      e.evt.preventDefault();
      gestureRef.current = { kind: 'pan', startX: e.evt.clientX, startY: e.evt.clientY, viewX: view.x, viewY: view.y };
      if (containerRef.current) containerRef.current.style.cursor = 'grabbing';
      return;
    }
    if (e.evt.button !== 0 || e.target !== e.target.getStage()) return;

    // Left button on empty space: start the marquee (Shift/Ctrl adds to the current selection)
    const additive = e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey;
    const start = e.target.getStage()?.getRelativePointerPosition();
    if (!start) return;
    gestureRef.current = { kind: 'marquee', startX: start.x, startY: start.y, base: additive ? selectedItemIds : [] };
    if (!additive) setSelection([]);
  };

  // Drop of a screen dragged from the sidebar list
  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const patternId = e.dataTransfer.getData(PATTERN_DRAG_TYPE);
    const itemRect = patternId ? getItemRect({ id: '', patternId, x: 0, y: 0 }, patterns) : null;
    if (!itemRect) return;

    const box = e.currentTarget.getBoundingClientRect();
    const worldX = (e.clientX - box.left - view.x) / view.scale;
    const worldY = (e.clientY - box.top - view.y) / view.scale;
    const dropped = { ...itemRect, x: worldX - itemRect.width / 2, y: worldY - itemRect.height / 2 };
    const snap = computeSnapToTargets(dropped, buildSnapTargets([]), SNAP_SCREEN_PX / view.scale);
    addItem(patternId, { x: snap.x, y: snap.y });
    setGuides(NO_GUIDES);
  };

  const step = getGridStep(view.scale);
  const left = -view.x / view.scale;
  const top = -view.y / view.scale;
  const right = (size.width - view.x) / view.scale;
  const bottom = (size.height - view.y) / view.scale;
  const hairline = 1 / view.scale;
  const fontSize = 13 / view.scale;

  const drawGrid = (major: boolean) => (context: Konva.Context, shape: Konva.Shape) => {
    context.beginPath();
    for (let i = Math.floor(left / step); i <= Math.ceil(right / step); i++) {
      if ((i % 5 === 0) !== major) continue;
      context.moveTo(i * step, top);
      context.lineTo(i * step, bottom);
    }
    for (let i = Math.floor(top / step); i <= Math.ceil(bottom / step); i++) {
      if ((i % 5 === 0) !== major) continue;
      context.moveTo(left, i * step);
      context.lineTo(right, i * step);
    }
    context.strokeShape(shape);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#0d1117]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(PATTERN_DRAG_TYPE)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={handleDrop}
    >
      {size.width > 0 && size.height > 0 && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          x={view.x}
          y={view.y}
          scaleX={view.scale}
          scaleY={view.scale}
          onWheel={handleWheel}
          onMouseDown={handleStageMouseDown}
          onContextMenu={(e) => e.evt.preventDefault()}
        >
          <Layer listening={false}>
            <Shape stroke="#161d29" strokeWidth={hairline} sceneFunc={drawGrid(false)} />
            <Shape stroke="#222c3b" strokeWidth={hairline} sceneFunc={drawGrid(true)} />
            <Line points={[left, 0, right, 0]} stroke="#3b4a63" strokeWidth={hairline * 1.5} />
            <Line points={[0, top, 0, bottom]} stroke="#3b4a63" strokeWidth={hairline * 1.5} />
          </Layer>

          <Layer>
            {itemRects.map(({ item, rect }) => {
              const pattern = patterns.find((p) => p.id === item.patternId);
              if (!pattern) return null;
              const texture = getPatternTexture(pattern);
              const selected = selectedSet.has(item.id);
              // A lone selected screen gets an editable HTML caption instead of the canvas one
              const hasEditableCaption = selected && selectedEntries.length === 1;
              const label = bounds ? getOffsetLabel(rect, bounds) : '';
              const cornerLabel = getCornerLabelMetrics(rect.width, rect.height);
              return (
                <Group
                  key={item.id}
                  x={rect.x}
                  y={rect.y}
                  draggable
                  onMouseDown={(e) => handleItemMouseDown(e, item.id)}
                  onDragStart={(e) => handleItemDragStart(e, item.id)}
                  onDragMove={handleItemDragMove}
                  onDragEnd={handleItemDragEnd}
                  onMouseEnter={(e) => {
                    const container = e.target.getStage()?.container();
                    if (container) container.style.cursor = 'move';
                  }}
                  onMouseLeave={(e) => {
                    const container = e.target.getStage()?.container();
                    if (container) container.style.cursor = 'default';
                  }}
                >
                  {texture && <KonvaImage image={texture} width={rect.width} height={rect.height} perfectDrawEnabled={false} />}
                  <Rect
                    width={rect.width}
                    height={rect.height}
                    stroke={selected ? '#38bdf8' : '#e5e7eb'}
                    strokeWidth={(selected ? 3 : 1.5) / view.scale}
                    listening={false}
                  />
                  {/* TL label in the corner of the screen, same look as in the exported canvas image */}
                  {label && (
                    <Text
                      x={cornerLabel.margin}
                      y={cornerLabel.margin}
                      text={label}
                      fontSize={cornerLabel.fontSize}
                      fontStyle="bold"
                      fontFamily="Arial, Helvetica, sans-serif"
                      fill="#ffffff"
                      stroke="#000000"
                      strokeWidth={Math.max(2, cornerLabel.fontSize * 0.2)}
                      fillAfterStrokeEnabled
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  )}
                  {/* A lone selected screen gets an editable HTML caption instead (see below) */}
                  {!hasEditableCaption && (
                    <Text
                      y={-fontSize * 1.6}
                      text={`${pattern.screenName || 'Untitled'}, ${rect.width} x ${rect.height} px, ${label}`}
                      fontSize={fontSize}
                      fill="#cbd5e1"
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  )}
                </Group>
              );
            })}
          </Layer>

          <Layer listening={false}>
            {bounds && (
              <>
                <Rect
                  x={bounds.minX}
                  y={bounds.minY}
                  width={resolution.width}
                  height={resolution.height}
                  stroke="#fbbf24"
                  strokeWidth={hairline * 1.5}
                  dash={[8 / view.scale, 6 / view.scale]}
                />
                <Text
                  x={bounds.minX}
                  y={bounds.maxY + 6 / view.scale}
                  text={`Total: ${resolution.width} x ${resolution.height} px`}
                  fontSize={fontSize}
                  fill="#fbbf24"
                />
              </>
            )}
            {selectedEntries.length > 1 && selectionBounds && (
              <Rect
                {...selectionBounds}
                stroke="#38bdf8"
                strokeWidth={hairline * 1.5}
                dash={[6 / view.scale, 4 / view.scale]}
              />
            )}
            {marquee && (
              <Rect
                {...marquee}
                fill="rgba(56, 189, 248, 0.12)"
                stroke="#38bdf8"
                strokeWidth={hairline}
              />
            )}
            {guides.vertical.map((x) => (
              <Line key={`v${x}`} points={[x, top, x, bottom]} stroke="#f472b6" strokeWidth={hairline} dash={[6 / view.scale, 4 / view.scale]} />
            ))}
            {guides.horizontal.map((y) => (
              <Line key={`h${y}`} points={[left, y, right, y]} stroke="#f472b6" strokeWidth={hairline} dash={[6 / view.scale, 4 / view.scale]} />
            ))}
          </Layer>
        </Stage>
      )}

      <div className="absolute right-3 top-3 flex items-center gap-1 rounded-md border border-gray-700 bg-gray-900/90 p-1 text-xs text-gray-200">
        <span className="px-2 tabular-nums text-gray-400">{Math.round(view.scale * 100)}%</span>
        <button
          type="button"
          onClick={() => fitToContent(bounds)}
          className="flex items-center gap-1 rounded px-2 py-1 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <Scan size={14} aria-hidden />
          Fit to content
        </button>
        <button
          type="button"
          onClick={() =>
            setView((v) => {
              const cx = size.width / 2;
              const cy = size.height / 2;
              return { scale: 1, x: cx - ((cx - v.x) / v.scale), y: cy - ((cy - v.y) / v.scale) };
            })
          }
          className="flex items-center gap-1 rounded px-2 py-1 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          <Maximize2 size={14} aria-hidden />
          100%
        </button>
      </div>

      {/* Caption of the selected screen with editable TL offset, in the place of the usual caption */}
      {selectionBounds && bounds && (
        <div
          className="absolute z-10 flex items-center gap-2 whitespace-nowrap rounded-md bg-gray-950/90 px-2 py-0.5 text-xs text-sky-200 shadow-lg"
          style={{
            left: clamp(view.x + selectionBounds.x * view.scale, 4, Math.max(4, size.width - CAPTION_EDITOR_WIDTH)),
            top: clamp(view.y + selectionBounds.y * view.scale - CAPTION_HEIGHT - 4, 4, Math.max(4, size.height - CAPTION_HEIGHT)),
          }}
        >
          <span className="max-w-48 truncate font-medium">{captionTitle}</span>
          <span className="text-gray-400">
            {selectionBounds.width} x {selectionBounds.height} px
          </span>
          <OffsetInputs
            offsetX={selectionBounds.x - bounds.minX}
            offsetY={selectionBounds.y - bounds.minY}
            onChange={setSelectedOffset}
          />
        </div>
      )}

      <p className="pointer-events-none absolute bottom-3 left-3 text-xs text-gray-500">
        Drag on empty space to select several screens (Shift/Ctrl adds, Ctrl+A all, Esc clears). Middle mouse button
        pans, wheel zooms. Snaps to the origin, screen edges and panel divisions, hold Alt to disable.
      </p>

      {itemRects.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-gray-500">
          Drag a screen here from the list, or press the Add button.
        </p>
      )}
    </div>
  );
}
