// How large the labels of the chains may be and where they go: never over each other or over the end of another
// chain. What does not fit is left out. Pure, all in pixels of the stage.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Height of a label and of the lengthwise side of the pill, at full size. */
export const LABEL_HEIGHT = 20;
/** The font of a label at full size. */
export const LABEL_FONT_PX = 12;
/** Below this share of its full size the text of a label cannot be read. */
const MIN_SCALE = 0.75;

// ---------- Badges: labels inside their own panels, for paper, where none may be left out ----------

/** A letter or figure as a share of the font size, rather more than less. */
export const CHAR_WIDTH = 0.66;

/** The words of a label, one to a line; `brief` leaves to the list all but the name and the overload. */
export function getBadgeLines(label: string, brief: boolean): string[] {
  const words = label.split(' ');
  return brief ? words.filter((word, i) => i === 0 || word === 'OVER') : words;
}

/**
 * The longest line and the most lines that the badges of any one panel of these chains take, on a drawing that shows
 * the panels `inPart`.
 */
export function getBadgeStack<Key>(
  chains: readonly { label: string; endLabel: string | null; level: string; panels: readonly Key[] }[],
  brief: boolean,
  inPart: (key: Key) => boolean = () => true,
): { chars: number; lines: number } {
  let chars = 0;
  let lines = 0;
  for (const { label, endLabel, level, panels } of chains) {
    const start = getBadgeLines(level === 'over' ? `${label} OVER` : label, brief);
    const end = endLabel === null ? [] : getBadgeLines(endLabel, brief);
    chars = Math.max(chars, ...[...start, ...end].map((line) => line.length));
    // Both labels are in one panel for a chain of one, and where a drawing shows no panel of it but the last
    const together = panels.length === 1 || panels.find(inPart) === panels[panels.length - 1];
    lines = Math.max(lines, start.length + (together ? end.length : 0), end.length);
  }
  return { chars, lines };
}

/** The smallest panel, in pixels of the stage, that takes badges of this many lines readably. */
export function getBadgeRoom(chars: number, lines: number): { width: number; height: number } {
  const font = LABEL_FONT_PX * MIN_SCALE;
  // Six pixels of the height go to the edges of the badges and the gap between two
  return { width: Math.ceil(chars * CHAR_WIDTH * font) + 4, height: Math.ceil(lines * font) + 6 };
}

/**
 * The badges of one panel under one another, as large as the panel lets them be. `width` is that of the widest line
 * at full size. Panels do not overlap, so badges never do.
 */
export function placeBadges(
  panel: Rect,
  badges: readonly { lines: number; width: number }[],
): { rect: Rect; scale: number }[] {
  const lines = badges.reduce((sum, b) => sum + b.lines, 0);
  const widest = Math.max(1, ...badges.map((b) => b.width));
  // One pixel between two of them, and one around the whole stack
  const spare = panel.height - 2 - (badges.length - 1) - badges.length;
  const scale = Math.min(1, (panel.width - 3) / widest, spare / Math.max(1, lines * LABEL_FONT_PX));
  const heights = badges.map((b) => b.lines * LABEL_FONT_PX * scale + 1);
  let y = panel.y + (panel.height - heights.reduce((sum, h) => sum + h, badges.length - 1)) / 2;
  return badges.map((badge, i) => {
    const width = badge.width * scale + 2;
    const rect = { x: panel.x + (panel.width - width) / 2, y, width, height: heights[i]! };
    y += heights[i]! + 1;
    return { rect, scale };
  });
}

export interface LabelSize {
  scale: number;
  upright: boolean;
  /** Without what follows the first space: a circuit without its phase. */
  short: boolean;
}

export interface LabelSizes {
  /** Above and below the screen, where they stand in a row, one to a column. */
  row: LabelSize | null;
  /** Left and right of it, one to a row; they stay level. */
  side: LabelSize | null;
  inside: LabelSize | null;
}

const fit = (scale: number, upright = false, short = false): LabelSize | null =>
  scale >= MIN_SCALE ? { scale, upright, short } : null;

/**
 * One size for all labels of a kind, so that a row of them reads the same way. `widest` is the widest text at full
 * size, `widestShort` the same for the short texts, `full` the share of full size the zoom asks for.
 */
export function sizeLabels(
  panel: { width: number; height: number },
  full: number,
  widest: number,
  widestShort: number,
): LabelSizes {
  const room = panel.width - 1;
  const level = fit(Math.min(full, room / widest));
  const row = level ?? fit(Math.min(full, room / LABEL_HEIGHT), true);
  return {
    row,
    side: fit(Math.min(full, (panel.height - 1) / LABEL_HEIGHT)),
    inside: level ?? fit(Math.min(full, room / widestShort), false, true) ?? row,
  };
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Side of a bucket of the lookup: a wall has thousands of labels, and each is only compared to its neighbors. */
const BUCKET = 64;

export interface Obstacle {
  owner: number;
  rect: Rect;
}

export interface LabelRequest {
  /** The chain it belongs to: its own ends do not stand in the way. */
  owner: number;
  /** Places to try, the preferred one first. */
  candidates: readonly Rect[];
}

/**
 * The place of every label in the order given, which is its priority; null for one that finds none. `ends` are the
 * ends of the chains.
 */
export function placeLabels(requests: readonly LabelRequest[], ends: readonly Obstacle[]): (Rect | null)[] {
  const buckets = new Map<string, Obstacle[]>();
  const eachBucket = (rect: Rect, visit: (key: string) => void) => {
    for (let x = Math.floor(rect.x / BUCKET); x <= Math.floor((rect.x + rect.width) / BUCKET); x++) {
      for (let y = Math.floor(rect.y / BUCKET); y <= Math.floor((rect.y + rect.height) / BUCKET); y++) {
        visit(`${x},${y}`);
      }
    }
  };
  const add = (obstacle: Obstacle) =>
    eachBucket(obstacle.rect, (key) => {
      const list = buckets.get(key);
      if (list) list.push(obstacle);
      else buckets.set(key, [obstacle]);
    });
  const isFree = (rect: Rect, owner: number) => {
    let free = true;
    eachBucket(rect, (key) => {
      free &&= !buckets.get(key)?.some((o) => o.owner !== owner && overlaps(rect, o.rect));
    });
    return free;
  };

  ends.forEach(add);
  return requests.map(({ owner, candidates }) => {
    const place = candidates.find((rect) => isFree(rect, owner)) ?? null;
    // A placed label is in the way of every chain, its own included
    if (place) add({ owner: -1, rect: place });
    return place;
  });
}
