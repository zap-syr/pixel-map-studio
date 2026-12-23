// The rows of the Projectors list: one group per surface that is split between projectors (pure).
import type { ColorTheme } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { getProjectorTargets, type ProjectorTarget } from './exportProjection';
import { getExportLabel, getExportTargets } from './exportTargets';
import { getProjectorColor, getProjectorName, getSurfaceMetrics, type ProjectorCrop } from './projection';
import { getProjectorKey } from './projectorKeys';

export interface ProjectorRow {
  key: string;
  index: number;
  name: string;
  /** Where its image starts within the whole image. */
  position: string;
  color: ColorTheme;
  crop: ProjectorCrop;
}

export interface ProjectorGroup {
  surface: SurfaceConfig;
  rows: ProjectorRow[];
}

export function getProjectorGroups(surfaces: readonly SurfaceConfig[]): ProjectorGroup[] {
  return surfaces
    .filter((s) => s.mode === 'projectors')
    .map((surface) => ({
      surface,
      rows: getSurfaceMetrics(surface).crops.map((crop) => ({
        key: getProjectorKey(surface.id, crop.index),
        index: crop.index,
        name: getProjectorName(surface, crop.index),
        position: `x ${crop.x}, y ${crop.y}`,
        color: getProjectorColor(surface, crop.index),
        crop,
      })),
    }));
}

/**
 * Label for exporting these projectors. With several split surfaces "PJ 2" is ambiguous, so one is named with its
 * surface, which comes last: a long label is cut at the end, and the projector must stay readable.
 */
export function getProjectorExportLabel(surfaces: readonly SurfaceConfig[], targets: readonly ProjectorTarget[]): string {
  const several = surfaces.filter((s) => s.mode === 'projectors').length > 1;
  const names = targets.map(({ surface, index }) => {
    const name = getProjectorName(surface, index);
    return several ? `${name} of ${surface.name || 'Untitled'}` : name;
  });
  return getExportLabel(names, 'projector');
}

/** What the export button saves: the checked projectors, or the shown one when none is checked. */
export function getProjectorBatch(
  surfaces: readonly SurfaceConfig[],
  checked: ReadonlySet<string>,
  activeKey: string,
): ProjectorTarget[] {
  const keyOf = (t: ProjectorTarget) => getProjectorKey(t.surface.id, t.index);
  return getExportTargets(
    getProjectorTargets(surfaces),
    (t) => checked.has(keyOf(t)),
    (t) => keyOf(t) === activeKey,
  );
}
