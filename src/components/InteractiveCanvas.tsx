import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import type Konva from 'konva';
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
  getOffsetLabel,
  getPanelLineTargets,
  getPositionForOffset,
  getRectSnapTargets,
  mergeSnapTargets,
  type SnapTargets,
} from '../lib/canvasCalc';
import { PATTERN_DRAG_TYPE } from '../lib/dnd';
import { getCornerLabelMetrics } from '../lib/drawPattern';
import { getPatternTexture } from '../lib/patternTexture';
import { useElementSize } from '../hooks/useElementSize';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import type { Bounds } from '../types/canvas';
import OffsetInputs from './OffsetInputs';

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

function isTextInput(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export default function InteractiveCanvas() {
  const { patterns } = usePatterns();
  const { activeCanvas, selectedItemId, addItem, moveItem, removeItem, selectItem } = useCanvases();

  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const [guides, setGuides] = useState<Guides>(NO_GUIDES);
  const stageRef = useRef<Konva.Stage | null>(null);

  const itemRects = useMemo(() => getItemRects(activeCanvas.items, patterns), [activeCanvas.items, patterns]);
  const bounds = useMemo(() => getBounds(itemRects.map((r) => r.rect)), [itemRects]);
  const resolution = getCanvasResolution(bounds);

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

  // Keyboard: Delete removes, arrows nudge (Shift = 10 px)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedItemId || isTextInput(e.target)) return;
      const selected = itemRects.find((r) => r.item.id === selectedItemId);
      if (!selected) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeItem(selectedItemId);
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
      moveItem(selectedItemId, selected.rect.x + d[0], selected.rect.y + d[1]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItemId, itemRects, removeItem, moveItem]);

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
  const buildSnapTargets = (excludeItemId: string | null): SnapTargets => {
    const minPanelSpacing = (SNAP_SCREEN_PX * 2) / view.scale;
    const others = itemRects.filter((r) => r.item.id !== excludeItemId);
    const parts: SnapTargets[] = [ORIGIN_TARGETS, getRectSnapTargets(others.map((r) => r.rect))];
    for (const { item, rect } of others) {
      const pattern = patterns.find((p) => p.id === item.patternId);
      if (pattern) parts.push(getPanelLineTargets(rect, pattern.panelResX, pattern.panelResY, minPanelSpacing));
    }
    return mergeSnapTargets(...parts);
  };

  const handleItemDragMove = (e: KonvaEventObject<DragEvent>, itemId: string, width: number, height: number) => {
    const node = e.target;
    if (node !== e.currentTarget) return;
    const dragged = { x: node.x(), y: node.y(), width, height };
    // Holding Alt disables snapping
    const snap = e.evt.altKey
      ? { x: dragged.x, y: dragged.y, verticalGuides: [], horizontalGuides: [] }
      : computeSnapToTargets(dragged, buildSnapTargets(itemId), SNAP_SCREEN_PX / view.scale);
    const x = Math.round(snap.x);
    const y = Math.round(snap.y);
    node.position({ x, y });
    setGuides({ vertical: snap.verticalGuides, horizontal: snap.horizontalGuides });
    moveItem(itemId, x, y);
  };

  const selectedEntry = itemRects.find((r) => r.item.id === selectedItemId);
  const selectedRect = selectedEntry?.rect;
  const selectedPattern = selectedEntry && patterns.find((p) => p.id === selectedEntry.item.patternId);

  /** Sets the TL offset of the selected screen (relative to the top-left of the canvas bounds). */
  const setSelectedOffset = (offsetX: number, offsetY: number) => {
    if (!selectedItemId || !bounds) return;
    const p = getPositionForOffset(bounds, offsetX, offsetY);
    moveItem(selectedItemId, p.x, p.y);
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
    const snap = computeSnapToTargets(dropped, buildSnapTargets(null), SNAP_SCREEN_PX / view.scale);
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
          draggable
          onWheel={handleWheel}
          onMouseDown={(e) => {
            if (e.target === e.target.getStage()) selectItem(null);
          }}
          onDragEnd={(e) => {
            // Only the stage itself (panning) is handled here; screens report via their own handlers
            if (e.target === e.target.getStage()) setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() }));
          }}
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
              const selected = item.id === selectedItemId;
              const label = bounds ? getOffsetLabel(rect, bounds) : '';
              const cornerLabel = getCornerLabelMetrics(rect.width, rect.height);
              return (
                <Group
                  key={item.id}
                  x={rect.x}
                  y={rect.y}
                  draggable
                  onMouseDown={(e) => {
                    e.cancelBubble = true;
                    selectItem(item.id);
                  }}
                  onDragMove={(e) => handleItemDragMove(e, item.id, rect.width, rect.height)}
                  onDragEnd={(e) => {
                    e.cancelBubble = true;
                    setGuides(NO_GUIDES);
                  }}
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
                  {/* The selected screen gets an editable HTML caption instead (see below) */}
                  {!selected && (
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
      {selectedRect && selectedPattern && bounds && (
        <div
          className="absolute z-10 flex items-center gap-2 whitespace-nowrap rounded-md bg-gray-950/90 px-2 py-0.5 text-xs text-sky-200 shadow-lg"
          style={{
            left: clamp(view.x + selectedRect.x * view.scale, 4, Math.max(4, size.width - CAPTION_EDITOR_WIDTH)),
            top: clamp(view.y + selectedRect.y * view.scale - CAPTION_HEIGHT - 4, 4, Math.max(4, size.height - CAPTION_HEIGHT)),
          }}
        >
          <span className="max-w-48 truncate font-medium">{selectedPattern.screenName || 'Untitled'}</span>
          <span className="text-gray-400">
            {selectedRect.width} x {selectedRect.height} px
          </span>
          <OffsetInputs
            offsetX={selectedRect.x - bounds.minX}
            offsetY={selectedRect.y - bounds.minY}
            onChange={setSelectedOffset}
          />
        </div>
      )}

      <p className="pointer-events-none absolute bottom-3 left-3 text-xs text-gray-500">
        Snaps to the origin, screen edges and panel divisions. Hold Alt to disable.
      </p>

      {itemRects.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-gray-500">
          Drag a screen here from the list, or press the Add button.
        </p>
      )}
    </div>
  );
}
