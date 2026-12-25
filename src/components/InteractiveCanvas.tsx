import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { flushSync } from 'react-dom';
import { Group, Image as KonvaImage, Layer, Line, Rect, Shape, Stage, Text } from 'react-konva';
import {
  ORIGIN_TARGETS,
  computeSnapToTargets,
  getItemRect,
  getItemsInRect,
  getOffsetLabel,
  getPanelLineTargets,
  getRectSnapTargets,
  getScreenCaption,
  getSelectionBounds,
  mergeSnapTargets,
  type SnapTargets,
} from '../lib/canvasCalc';
import { isSnapping } from '../lib/appSettings';
import { getUnplacedMembers, layoutGroupRow } from '../lib/canvasLibrary';
import { GROUP_DRAG_TYPE, PATTERN_DRAG_TYPE } from '../lib/dnd';
import { isModalOpen, isTextEntry, isTextInput, leaveField } from '../lib/domFocus';
import { getCornerLabelMetrics } from '../lib/drawPattern';
import { setPanCursor } from '../lib/panCursor';
import { getPatternTexture, keepPatternTextures } from '../lib/patternTexture';
import { getCanvasMetrics } from '../lib/screenLabels';
import { matchesModShortcut } from '../lib/shortcuts';
import { BUTTON_ZOOM_STEP, applyViewGesture, clampScale, setViewScaleAround, zoomViewAround } from '../lib/viewZoom';
import { useCanvasColors } from '../hooks/useCanvasColors';
import { useCanvasLayout } from '../hooks/useCanvasLayout';
import { useElementSize } from '../hooks/useElementSize';
import { useLogoImagesVersion } from '../hooks/useLogoImagesVersion';
import { useViewportCommands } from '../hooks/useViewportCommands';
import { useEditTarget } from '../hooks/useEditTarget';
import { useWheelGestures } from '../hooks/useWheelGestures';
import { appSettings } from '../store/appSettingsStore';
import type { CanvasView } from '../store/CanvasUiContext';
import { beginGesture, endGesture, runHeld } from '../store/historyStamp';
import { useCanvases } from '../store/useCanvases';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import type { Bounds, Rect as CanvasRect } from '../types/canvas';
import { isMacPlatform } from './ui/textHelpers';
import { CANVAS_SHORTCUTS } from './viewport/shortcutRows';
import ViewportStatusBar from './viewport/ViewportStatusBar';
import ZoomToolbar from './viewport/ZoomToolbar';

// Only the left button drags screens; the middle button pans the view (handled manually below)
Konva.dragButtons = [0];

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 16;
/** Snap distance in screen pixels (converted to canvas units by the current zoom). */
const SNAP_SCREEN_PX = 8;
const FIT_PADDING = 60;
/** The corner label is drawn into the exported image too, so it keeps the export's white-on-black look. */
const EXPORT_LABEL_FILL = '#ffffff';
const EXPORT_LABEL_STROKE = '#000000';

/** Caption above a screen, in screen pixels (it does not scale with the zoom). */
const CAPTION_FONT_PX = 13;
const CAPTION_HEIGHT_PX = 20;
const CAPTION_PADDING_PX = 6;
/** Screens narrower than this on screen get no caption. */
const CAPTION_MIN_WIDTH_PX = 32;
const captionMeter = new Konva.Text({ fontSize: CAPTION_FONT_PX });

interface Guides {
  vertical: number[];
  horizontal: number[];
}

const NO_GUIDES: Guides = { vertical: [], horizontal: [] };

/** A "nice" grid step (1, 2, 5 x 10^n) so that grid lines stay roughly 40 screen px apart. */
function getGridStep(scale: number): number {
  const raw = 40 / scale;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  const mantissa = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return Math.max(1, mantissa * pow);
}

/** Pointer gesture in progress on the empty canvas space; `x`, `y` are the last position of the pointer. */
type Gesture =
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'marquee'; x: number; y: number; startX: number; startY: number; base: string[] };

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
  const { patterns, screenGroups } = usePatterns();
  const {
    activeCanvas,
    selectedItemIds,
    addItem,
    addItems,
    moveItems,
    removeItems,
    selectItem,
    setSelection,
    toggleSelection,
    selectAll,
  } = useCanvases();
  const colors = useCanvasColors();
  const { projectEpoch } = useProject();
  const { getCanvasView, setCanvasView } = useCanvasUi();
  // Identifies the canvas for its remembered zoom and pan; a replaced project may reuse canvas ids
  const viewKey = `${projectEpoch}|${activeCanvas.id}`;

  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const [view, setView] = useState<CanvasView>(() => getCanvasView(viewKey) ?? { x: 0, y: 0, scale: 1 });
  const [guides, setGuides] = useState<Guides>(NO_GUIDES);
  const [marquee, setMarquee] = useState<CanvasRect | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const { itemRects, bounds, resolution, selectedSet, selectedEntries, selectionRect: selectionBounds } = useCanvasLayout();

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
      const scale = clampScale(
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

  const fittedFor = useRef<string | null>(null);
  // Remembers the view of the canvas it belongs to (declared before the effect that switches canvases)
  useLayoutEffect(() => {
    if (fittedFor.current !== null) setCanvasView(fittedFor.current, view);
  }, [view, setCanvasView]);

  /** Back to the remembered view of a canvas, or fit when it is opened for the first time. */
  const openView = useCallback(
    (key: string, target: Bounds | null) => {
      const remembered = getCanvasView(key);
      if (remembered) setView(remembered);
      else fitToContent(target);
    },
    [getCanvasView, fitToContent],
  );

  // When the stage gets its size, and whenever another canvas is opened; before the paint, so no unfitted view shows
  useLayoutEffect(() => {
    if (size.width === 0 || fittedFor.current === viewKey) return;
    fittedFor.current = viewKey;
    openView(viewKey, bounds);
  }, [viewKey, size.width, bounds, openView]);

  // The first screen on an empty canvas would mostly be out of view: fit then
  const counted = useRef<{ key: string; count: number } | null>(null);
  useEffect(() => {
    const before = counted.current;
    counted.current = { key: viewKey, count: itemRects.length };
    if (before?.key === viewKey && before.count === 0 && itemRects.length > 0) fitToContent(bounds);
  }, [viewKey, itemRects.length, bounds, fitToContent]);

  useEditTarget(() => ({
    canvas: true,
    delete: selectedItemIds.length > 0 ? () => removeItems(selectedItemIds) : null,
    selectAll,
  }));
  // A view switch in the middle of a drag
  useEffect(() => endGesture, []);
  useEffect(() => keepPatternTextures(patterns), [patterns]);

  // Keyboard: Ctrl+A selects all, Esc clears, Delete removes, arrows nudge the selection (Shift = 10 px)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // defaultPrevented: a control used the key, for example ArrowUp opening the zoom menu
      if (e.defaultPrevented || isModalOpen() || isTextInput(e.target)) return;

      if (matchesModShortcut(e, 'a', isMacPlatform())) {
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
      // A held arrow is one step of the history
      runHeld(e.repeat, () => moveItems(selectedItemIds, d[0], d[1]));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItemIds, selectAll, setSelection, removeItems, moveItems]);

  /** The marquee from where it began to the pointer, and the selection it makes. */
  const updateMarquee = useCallback(() => {
    const g = gestureRef.current;
    const box = containerRef.current?.getBoundingClientRect();
    if (g?.kind !== 'marquee' || !box) return;
    const { view: v, itemRects: rects, setSelection: select } = latest.current;
    const rect = {
      x: g.startX,
      y: g.startY,
      width: (g.x - box.left - v.x) / v.scale - g.startX,
      height: (g.y - box.top - v.y) / v.scale - g.startY,
    };
    setMarquee(rect);
    select([...new Set([...g.base, ...getItemsInRect(rects, rect)])]);
  }, [containerRef]);

  // A wheel or a zoom key moves the canvas under a resting pointer: the far corner stays with the pointer
  useEffect(() => updateMarquee(), [view, updateMarquee]);

  // Window-level pointer listeners keep panning and the marquee working outside the stage
  useEffect(() => {
    const end = () => {
      if (!gestureRef.current) return;
      gestureRef.current = null;
      setMarquee(null);
      setPanCursor(false);
    };

    const onMove = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g) return;
      // A release that was not reported: the button of the gesture is no longer down
      if ((e.buttons & (g.kind === 'pan' ? 4 : 1)) === 0) {
        end();
        return;
      }
      // A pan goes by the movement since the last event, so that a zoom in the middle of it stays
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      g.x = e.clientX;
      g.y = e.clientY;
      if (g.kind === 'pan') setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      else updateMarquee();
    };

    // Only the button that started the gesture ends it
    const onUp = (e: MouseEvent) => {
      if (e.button === (gestureRef.current?.kind === 'pan' ? 1 : 0)) end();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    // Over a disabled control there is no mouseup, only pointerup; another window taking over reports neither
    window.addEventListener('pointerup', onUp);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('blur', end);
      // A view switch in the middle of a gesture
      gestureRef.current = null;
      setPanCursor(false);
    };
  }, [updateMarquee]);

  useWheelGestures(containerRef, (gesture, pointer) => {
    // A screen is held down: Konva keeps a dragged screen at its offset on screen, so it would jump
    if (pointer.buttons & 1 && gestureRef.current?.kind !== 'marquee') return;
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const anchor = { x: pointer.clientX - box.left, y: pointer.clientY - box.top };
    setView((v) => applyViewGesture(v, gesture, anchor, MIN_ZOOM, MAX_ZOOM));
  });

  // Toolbar buttons and keys zoom around the center of the stage
  const zoomBy = (factor: number) =>
    setView((v) => zoomViewAround(v, factor, { x: size.width / 2, y: size.height / 2 }, MIN_ZOOM, MAX_ZOOM));
  const zoomTo = (scale: number) =>
    setView((v) => setViewScaleAround(v, scale, { x: size.width / 2, y: size.height / 2 }, MIN_ZOOM, MAX_ZOOM));
  const zoomToActualSize = () => zoomTo(1);
  const canZoomIn = view.scale < MAX_ZOOM;
  const canZoomOut = view.scale > MIN_ZOOM;
  useViewportCommands({
    zoomIn: () => zoomBy(BUTTON_ZOOM_STEP),
    zoomOut: () => zoomBy(1 / BUTTON_ZOOM_STEP),
    fit: () => fitToContent(bounds),
    actualSize: zoomToActualSize,
    // The toolbar of the canvas is always on
    zoomable: true,
    canZoomIn,
    canZoomOut,
  });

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

  /** `rect` pulled to what it snaps to, or left where it is when the settings and Alt say so. */
  const snapIfOn = (rect: CanvasRect, excludeItemIds: readonly string[], altKey: boolean) =>
    isSnapping(appSettings.getState().snapping, altKey)
      ? computeSnapToTargets(rect, buildSnapTargets(excludeItemIds), SNAP_SCREEN_PX / view.scale)
      : { x: rect.x, y: rect.y, verticalGuides: [], horizontalGuides: [] };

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
    beginGesture();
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
    const snap = snapIfOn(moved, drag.ids, e.evt.altKey);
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
    endGesture();
  };

  /**
   * A press on the canvas first ends an open field edit. Konva changes the selection or starts a drag on
   * mousedown, before the browser blurs the field: a typed position would be lost with the field, or be applied
   * after the drag. Flushed, so Konva handles the press with the committed positions.
   */
  const endFieldEdit = () => {
    const field = document.activeElement;
    if (field instanceof HTMLElement && isTextEntry(field)) flushSync(() => leaveField(field));
  };

  const handleStageMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    // Also prevents the autoscroll of a middle press that starts nothing
    if (e.evt.button === 1) e.evt.preventDefault();
    // A second button does not replace a running gesture
    if (gestureRef.current) return;
    if (e.evt.button === 1) {
      // Middle button: pan the view
      gestureRef.current = { kind: 'pan', x: e.evt.clientX, y: e.evt.clientY };
      setPanCursor(true);
      return;
    }
    if (e.evt.button !== 0 || e.target !== e.target.getStage()) return;

    // Left button on empty space: start the marquee (Shift/Ctrl adds to the current selection)
    const additive = e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey;
    const start = e.target.getStage()?.getRelativePointerPosition();
    if (!start) return;
    gestureRef.current = {
      kind: 'marquee',
      x: e.evt.clientX,
      y: e.evt.clientY,
      startX: start.x,
      startY: start.y,
      base: additive ? selectedItemIds : [],
    };
    if (!additive) setSelection([]);
  };

  // Drop of a screen, or of a whole group, dragged from the sidebar library
  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const worldX = (e.clientX - box.left - view.x) / view.scale;
    const worldY = (e.clientY - box.top - view.y) / view.scale;
    const snapRect = (width: number, height: number) =>
      snapIfOn({ x: Math.round(worldX - width / 2), y: Math.round(worldY - height / 2), width, height }, [], e.altKey);

    const groupId = e.dataTransfer.getData(GROUP_DRAG_TYPE);
    const group = groupId ? screenGroups.find((g) => g.id === groupId) : undefined;
    if (group) {
      // The group's screens that are not on the canvas yet, side by side around the drop point
      const placed = new Set(activeCanvas.items.map((i) => i.patternId));
      const sizes = getUnplacedMembers(group, patterns, placed).flatMap((p) => {
        const rect = getItemRect({ id: '', patternId: p.id, x: 0, y: 0 }, patterns);
        return rect ? [{ patternId: p.id, width: rect.width, height: rect.height }] : [];
      });
      if (sizes.length === 0) return;
      const row = layoutGroupRow(sizes, { x: 0, y: 0 });
      const snap = snapRect(row.width, row.height);
      addItems(layoutGroupRow(sizes, { x: snap.x, y: snap.y }).entries);
      setGuides(NO_GUIDES);
      return;
    }

    const patternId = e.dataTransfer.getData(PATTERN_DRAG_TYPE);
    const itemRect = patternId ? getItemRect({ id: '', patternId, x: 0, y: 0 }, patterns) : null;
    if (!itemRect) return;
    const snap = snapRect(itemRect.width, itemRect.height);
    addItem(patternId, { x: snap.x, y: snap.y });
    setGuides(NO_GUIDES);
  };

  const step = getGridStep(view.scale);
  const left = -view.x / view.scale;
  const top = -view.y / view.scale;
  const right = (size.width - view.x) / view.scale;
  const bottom = (size.height - view.y) / view.scale;
  const hairline = 1 / view.scale;
  const fontSize = CAPTION_FONT_PX / view.scale;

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
    <div className="flex h-full w-full flex-col">
      <div
        ref={containerRef}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ backgroundColor: colors.background }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(PATTERN_DRAG_TYPE) || e.dataTransfer.types.includes(GROUP_DRAG_TYPE)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={handleDrop}
        // Pointer down comes before the mousedown that Konva acts on
        onPointerDownCapture={endFieldEdit}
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
            onMouseDown={handleStageMouseDown}
            onContextMenu={(e) => e.evt.preventDefault()}
          >
            <Layer listening={false}>
              <Shape stroke={colors.gridMinor} strokeWidth={hairline} sceneFunc={drawGrid(false)} />
              <Shape stroke={colors.gridMajor} strokeWidth={hairline} sceneFunc={drawGrid(true)} />
              <Line points={[left, 0, right, 0]} stroke={colors.axis} strokeWidth={hairline * 1.5} />
              <Line points={[0, top, 0, bottom]} stroke={colors.axis} strokeWidth={hairline * 1.5} />
            </Layer>

            <Layer>
              {itemRects.map(({ item, rect }) => {
                const pattern = patterns.find((p) => p.id === item.patternId);
                if (!pattern) return null;
                const texture = getPatternTexture(pattern);
                const selected = selectedSet.has(item.id);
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
                      stroke={selected ? colors.selection : colors.outline}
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
                        fill={EXPORT_LABEL_FILL}
                        stroke={EXPORT_LABEL_STROKE}
                        strokeWidth={Math.max(2, cornerLabel.fontSize * 0.2)}
                        fillAfterStrokeEnabled
                        listening={false}
                        perfectDrawEnabled={false}
                      />
                    )}
                  </Group>
                );
              })}
            </Layer>

            <Layer listening={false}>
              {/* Captions (name, size, position; read-only) above the screens, so no other screen covers them.
                  Each is as wide as its text, at most as wide as its screen. */}
              {bounds &&
                itemRects.map(({ item, rect }) => {
                  const pattern = patterns.find((p) => p.id === item.patternId);
                  if (!pattern) return null;
                  const caption = getScreenCaption(pattern.screenName, rect, bounds);
                  // The spare pixel keeps a text that fits from being cut by rounding
                  const fullWidth = Math.ceil(captionMeter.measureSize(caption).width) + 1 + CAPTION_PADDING_PX * 2;
                  const width = Math.min(fullWidth, rect.width * view.scale);
                  if (width < CAPTION_MIN_WIDTH_PX) return null;
                  const height = CAPTION_HEIGHT_PX / view.scale;
                  return (
                    <Group key={item.id} x={rect.x} y={rect.y - height - 3 / view.scale}>
                      <Rect width={width / view.scale} height={height} fill={colors.captionBackground} cornerRadius={4 / view.scale} />
                      <Text
                        x={CAPTION_PADDING_PX / view.scale}
                        width={(width - CAPTION_PADDING_PX * 2) / view.scale}
                        height={height}
                        verticalAlign="middle"
                        wrap="none"
                        ellipsis
                        text={caption}
                        fontSize={fontSize}
                        fill={selectedSet.has(item.id) ? colors.selection : colors.caption}
                        perfectDrawEnabled={false}
                      />
                    </Group>
                  );
                })}
              {bounds && (
                <>
                  <Rect
                    x={bounds.minX}
                    y={bounds.minY}
                    width={resolution.width}
                    height={resolution.height}
                    stroke={colors.total}
                    strokeWidth={hairline * 1.5}
                    dash={[8 / view.scale, 6 / view.scale]}
                  />
                  <Text
                    x={bounds.minX}
                    y={bounds.maxY + 6 / view.scale}
                    text={`Total: ${resolution.width} x ${resolution.height} px`}
                    fontSize={fontSize}
                    fill={colors.total}
                  />
                </>
              )}
              {selectedEntries.length > 1 && selectionBounds && (
                <Rect
                  {...selectionBounds}
                  stroke={colors.selection}
                  strokeWidth={hairline * 1.5}
                  dash={[6 / view.scale, 4 / view.scale]}
                />
              )}
              {marquee && (
                <Rect
                  {...marquee}
                  fill={colors.marqueeFill}
                  stroke={colors.selection}
                  strokeWidth={hairline}
                />
              )}
              {guides.vertical.map((x) => (
                <Line key={`v${x}`} points={[x, top, x, bottom]} stroke={colors.guide} strokeWidth={hairline} dash={[6 / view.scale, 4 / view.scale]} />
              ))}
              {guides.horizontal.map((y) => (
                <Line key={`h${y}`} points={[left, y, right, y]} stroke={colors.guide} strokeWidth={hairline} dash={[6 / view.scale, 4 / view.scale]} />
              ))}
            </Layer>
          </Stage>
        )}

        <ZoomToolbar
          scale={view.scale}
          onZoomIn={() => zoomBy(BUTTON_ZOOM_STEP)}
          onZoomOut={() => zoomBy(1 / BUTTON_ZOOM_STEP)}
          onFit={() => fitToContent(bounds)}
          onActualSize={zoomToActualSize}
          onZoomTo={zoomTo}
          canZoomIn={canZoomIn}
          canZoomOut={canZoomOut}
          fitTooltip="Fit to content"
        />

        {itemRects.length === 0 && (
          <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-body text-fg-subtle">
            {/* Solid backing: the axes cross right behind the text */}
            <span className="rounded-control bg-app px-3 py-1.5">Drag a screen here from the list, or press the Add button.</span>
          </p>
        )}
      </div>
      <ViewportStatusBar
        metrics={getCanvasMetrics(resolution, itemRects.length)}
        shortcutsTitle="Canvas shortcuts"
        shortcuts={CANVAS_SHORTCUTS}
      />
    </div>
  );
}
