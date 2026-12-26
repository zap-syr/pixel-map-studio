import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { computePlacement, type Align, type Side } from './placement';

interface FloatingLayerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'style' | 'children'> {
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  side?: Side;
  align?: Align;
  offset?: number;
  /** The layer is at least as wide as the trigger (select list). */
  matchAnchorWidth?: boolean;
  maxWidth?: number;
  /** Upper bound for the height; the content scrolls inside it. */
  maxHeight?: number;
  flipThreshold?: number;
  /** For side `right`: moves the layer down from the top of the anchor. */
  shift?: number;
  ref?: Ref<HTMLDivElement>;
}

const VIEWPORT_MARGIN = 8;

/**
 * Popover primitive: rendered in a portal on document.body (escapes every overflow container), placed
 * next to the anchor with flip, shift and a viewport-bound max height. It re-measures on window resize and on
 * scroll of any ancestor. Hidden until the first measurement so it never flashes at a wrong position.
 */
export default function FloatingLayer({
  anchorRef,
  children,
  side = 'bottom',
  align = 'start',
  offset = 4,
  matchAnchorWidth = false,
  maxWidth,
  maxHeight,
  flipThreshold,
  shift,
  ref,
  className = '',
  ...rest
}: FloatingLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number; side: Side; maxHeight: number; minWidth?: number } | null>(
    null,
  );
  const [shown, setShown] = useState(false);

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      layerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const measure = useCallback(() => {
    const layer = layerRef.current;
    const anchor = anchorRef.current;
    if (!layer || !anchor) return;
    const a = anchor.getBoundingClientRect();
    // Natural height: the content height plus the border (scrollHeight ignores the border)
    const naturalHeight = layer.scrollHeight + (layer.offsetHeight - layer.clientHeight);
    const placement = computePlacement({
      anchor: { x: a.x, y: a.y, width: a.width, height: a.height },
      size: { width: layer.offsetWidth, height: naturalHeight },
      viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      side,
      align,
      offset,
      margin: VIEWPORT_MARGIN,
      maxHeight,
      flipThreshold,
      shift,
    });
    setPosition((prev) =>
      prev &&
      prev.x === placement.x &&
      prev.y === placement.y &&
      prev.side === placement.side &&
      prev.maxHeight === placement.maxHeight &&
      prev.minWidth === (matchAnchorWidth ? a.width : undefined)
        ? prev
        : { ...placement, minWidth: matchAnchorWidth ? a.width : undefined },
    );
  }, [anchorRef, side, align, offset, matchAnchorWidth, maxHeight, flipThreshold, shift]);

  // Measure after every render of the content (its size can change), before the browser paints
  useLayoutEffect(() => {
    measure();
  });

  useEffect(() => {
    const onChange = () => measure();
    window.addEventListener('resize', onChange);
    // Capture: scroll events of any ancestor container do not bubble
    window.addEventListener('scroll', onChange, true);
    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
    };
  }, [measure]);

  // Fade in one frame after the first placement so the transition actually runs
  const placed = position !== null;
  useEffect(() => {
    if (!placed) return;
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [placed]);

  const actualSide = position?.side ?? side;
  const hiddenOffset = { bottom: '-translate-y-1', top: 'translate-y-1', right: '-translate-x-1' }[actualSide];

  return createPortal(
    <div
      {...rest}
      ref={setRefs}
      // app-no-drag: a popover can lie over the drag region of the desktop title bar
      className={`app-no-drag fixed z-[70] w-max overflow-y-auto overscroll-contain transition-[opacity,translate] duration-(--dur-2) ease-(--ease-out) ${
        shown ? 'translate-y-0 opacity-100' : `${hiddenOffset} opacity-0`
      } ${className}`}
      style={{
        left: position?.x ?? 0,
        top: position?.y ?? 0,
        minWidth: position?.minWidth,
        maxWidth,
        maxHeight: position?.maxHeight,
        visibility: position ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
