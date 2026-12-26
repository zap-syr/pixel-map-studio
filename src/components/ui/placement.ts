/** Pure placement math for popovers, menus and tooltips (flip, shift, size). All values are in CSS px. */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** `right` is for a list beside its item: it goes to the left only where the right has no room. */
export type Side = 'top' | 'bottom' | 'right';
export type Align = 'start' | 'center' | 'end';

export interface PlacementInput {
  /** Bounding rect of the trigger, in viewport coordinates. */
  anchor: Rect;
  /** Natural (unconstrained) size of the floating element. */
  size: Size;
  viewport: Size;
  /** Preferred side; the opposite one is used when it fits clearly better. */
  side: Side;
  align: Align;
  /** Gap between the trigger and the floating element. */
  offset: number;
  /** Minimum distance kept from the viewport edges. */
  margin: number;
  /** Upper bound for the height (the content scrolls beyond it). */
  maxHeight?: number;
  /**
   * Height that should fit on the preferred side before the element flips. Defaults to the natural height;
   * long lists pass a smaller value (for example 240) so they only flip when the room is really short.
   */
  flipThreshold?: number;
  /** For `right`: moves the element down from the top of the trigger. */
  shift?: number;
}

export interface Placement {
  x: number;
  y: number;
  side: Side;
  /** Height available on the chosen side, capped by `maxHeight`. */
  maxHeight: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), Math.max(min, max));

export function computePlacement(input: PlacementInput): Placement {
  const { anchor, size, viewport, align, offset, margin } = input;
  const cap = input.maxHeight ?? Number.POSITIVE_INFINITY;

  if (input.side === 'right') {
    const right = anchor.x + anchor.width + offset;
    const fits = right + size.width <= viewport.width - margin;
    const x = clamp(fits ? right : anchor.x - offset - size.width, margin, viewport.width - margin - size.width);
    const maxHeight = Math.max(0, Math.min(cap, viewport.height - 2 * margin));
    const height = Math.min(size.height, maxHeight);
    const y = clamp(anchor.y + (input.shift ?? 0), margin, viewport.height - margin - height);
    return { x, y, side: 'right', maxHeight };
  }

  const spaceBelow = viewport.height - margin - (anchor.y + anchor.height) - offset;
  const spaceAbove = anchor.y - margin - offset;
  const space = (side: Side) => (side === 'bottom' ? spaceBelow : spaceAbove);

  const needed = Math.min(input.flipThreshold ?? size.height, size.height, cap);
  const opposite: Side = input.side === 'bottom' ? 'top' : 'bottom';
  const side = space(input.side) < needed && space(opposite) > space(input.side) ? opposite : input.side;

  const maxHeight = Math.max(0, Math.min(cap, space(side)));
  const height = Math.min(size.height, maxHeight);

  const y = side === 'bottom' ? anchor.y + anchor.height + offset : anchor.y - offset - height;

  let x: number;
  if (align === 'start') x = anchor.x;
  else if (align === 'end') x = anchor.x + anchor.width - size.width;
  else x = anchor.x + anchor.width / 2 - size.width / 2;
  // Shift along the cross axis so the element stays inside the viewport margin
  x = clamp(x, margin, viewport.width - margin - size.width);

  return { x, y, side, maxHeight };
}
