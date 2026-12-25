import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import FloatingLayer from '../ui/FloatingLayer';
import type { Align, Side } from '../ui/placement';

interface StagePopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  /** Accessible name. */
  label: string;
  onClose: () => void;
  side?: Side;
  align?: Align;
  className?: string;
  children: ReactNode;
}

/** Lists of a Select or a menu are portals of their own: a press on them is not outside. */
const NESTED = '[role="listbox"],[role="menu"]';

/**
 * A small form next to something on the stage. It takes the focus, closes on Escape or a press outside, and gives
 * the focus back to where it was.
 */
export default function StagePopover({ anchorRef, label, onClose, side = 'bottom', align = 'start', className = '', children }: StagePopoverProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef(onClose);
  useLayoutEffect(() => {
    latest.current = onClose;
  });

  useEffect(() => {
    const before = document.activeElement;
    const layer = layerRef.current;
    // Once the layer is placed: a hidden element takes no focus
    const frame = requestAnimationFrame(() => {
      // One by one: a selector list would take whichever comes first in the form
      const first =
        layer?.querySelector<HTMLElement>('[data-autofocus] input') ??
        layer?.querySelector<HTMLElement>('input, button');
      (first ?? layer)?.focus({ preventScroll: true });
      if (first instanceof HTMLInputElement) first.select();
    });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      // A press on the button that opened it is left to the button, which closes it itself
      if (layer?.contains(target) || anchorRef.current?.contains(target) || target.closest(NESTED)) return;
      latest.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown, true);
      const lost = document.activeElement === document.body || layer?.contains(document.activeElement);
      // Not to the hidden button of a context menu: the focus then stays with the stage
      if (lost && before instanceof HTMLElement && before.isConnected && !before.closest('[aria-hidden]')) {
        before.focus({ preventScroll: true });
      }
    };
  }, [anchorRef]);

  return (
    <FloatingLayer
      ref={layerRef}
      anchorRef={anchorRef}
      side={side}
      align={align}
      offset={8}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        latest.current();
      }}
      className={`rounded-panel border border-popover bg-raised p-4 shadow-popover outline-none ${className}`}
    >
      {children}
    </FloatingLayer>
  );
}
