/** Share of a limit above which a load is shown amber; above the limit itself it is red. */
export const NEAR_LIMIT = 0.95;

export type LoadLevel = 'ok' | 'near' | 'over';

// Loads exactly on a limit must not turn red through floating point
const EPSILON = 1e-9;

export function getLevel(ratio: number): LoadLevel {
  if (ratio > 1 + EPSILON) return 'over';
  return ratio > NEAR_LIMIT + EPSILON ? 'near' : 'ok';
}

/** Whole percent that never contradicts the color: 100.3% is shown as 101%, not as a red "100%". */
export function toPercent(ratio: number): number {
  const percent = Math.round(ratio * 100);
  const level = getLevel(ratio);
  if (level === 'over') return Math.max(101, percent);
  return level === 'near' ? Math.max(96, percent) : percent;
}
