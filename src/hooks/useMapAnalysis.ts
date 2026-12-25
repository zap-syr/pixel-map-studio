import { analyzeOutputMap, type MapAnalysis } from '../lib/outputMap/checks';
import { usePatterns } from '../store/usePatterns';
import type { OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';

/** A map and a screen list are never changed in place, so their checks are computed once for all who show them. */
const cache = new WeakMap<OutputMap, { patterns: readonly PatternConfig[]; analysis: MapAnalysis }>();

export function getMapAnalysis(map: OutputMap, patterns: readonly PatternConfig[]): MapAnalysis {
  const known = cache.get(map);
  if (known?.patterns === patterns) return known.analysis;
  const analysis = analyzeOutputMap(map, patterns);
  cache.set(map, { patterns, analysis });
  return analysis;
}

export function useMapAnalysis(map: OutputMap | null): MapAnalysis | null {
  const { patterns } = usePatterns();
  return map ? getMapAnalysis(map, patterns) : null;
}
