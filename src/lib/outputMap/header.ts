// What the header above an output frame has room for, by the measured widths of its texts (pure).

/** Widths in px of the texts of one header. */
export interface HeaderWidths {
  name: number;
  /**
   * The room kept for a name: a long one shrinks to it, and a shorter one gets it too, so that the outputs of
   * a map decide alike about the size beside their names.
   */
  shortName: number;
  size: number;
  sizeAndRate: number;
  /** The word of the flag; 0 without one. */
  flag: number;
}

export interface HeaderFit {
  /** The frame's width, or a little more so that a short name stays whole beside the menu. */
  width: number;
  /** Between the texts; the menu needs none, its button has room of its own around the dots. */
  gap: number;
  size: 'rate' | 'size' | null;
  /** How the flag shows; null without one, or where there is no room for it (the frame is red all the same). */
  flag: 'text' | 'icon' | null;
  /** Where not even a short name fits beside the menu, the menu lies over its end and shows on hover and focus. */
  menu: 'beside' | 'over';
}

export const HEADER_MENU_WIDTH = 20;
const FLAG_ICON_WIDTH = 14;
const FLAG_ICON_GAP = 6;
/** Below this frame width the parts move closer. */
const TIGHT_WIDTH = 190;

/**
 * No size is ever cut, and a short name neither: what does not fit is left out, the refresh rate first, then the
 * word of the flag, then the size. A long name shrinks, as far as `shortName`, to keep the size beside it.
 * `spill` is the room beside the frame that a header may use where the frame is too narrow for name and menu.
 */
export function fitFrameHeader(frame: number, spill: number, widths: HeaderWidths): HeaderFit {
  const gap = frame < TIGHT_WIDTH ? 6 : 8;
  const flagged = widths.flag > 0;
  /** What has to stay whole beside the menu. */
  const own = Math.min(widths.name, widths.shortName);
  const width = Math.max(frame, Math.min(own + HEADER_MENU_WIDTH, frame + spill));
  const name = Math.max(widths.name, widths.shortName);

  const icon = flagged ? FLAG_ICON_WIDTH : 0;
  const word = flagged ? FLAG_ICON_WIDTH + FLAG_ICON_GAP + widths.flag : 0;
  const fits = (first: number, ...rest: number[]) =>
    rest.reduce((sum, part) => sum + (part > 0 ? gap + part : 0), first + HEADER_MENU_WIDTH) <= width;
  const fit = (size: HeaderFit['size'], flag: HeaderFit['flag']): HeaderFit => ({
    width,
    gap,
    size,
    flag: flagged ? flag : null,
    menu: own + HEADER_MENU_WIDTH <= width ? 'beside' : 'over',
  });

  if (fits(name, widths.sizeAndRate, word)) return fit('rate', 'text');
  if (fits(name, widths.size, word)) return fit('size', 'text');
  if (fits(widths.shortName, widths.size, icon)) return fit('size', 'icon');
  if (fits(own, word)) return fit(null, 'text');
  if (fits(own, icon)) return fit(null, 'icon');
  return fit(null, null);
}
