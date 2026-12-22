import { useRef } from 'react';
import { pickFields } from '../../lib/surfaceFields';
import type { SurfaceConfig } from '../../types/surface';

/**
 * For number fields whose change touches more than the number they show (the overlap switches to manual, a
 * typed side or size sets the unrounded px per meter): Escape puts back every setting the edit wrote, as it was
 * when the field got the focus. One field is edited at a time, so fields of a component can share it.
 */
export function useRevertibleEdit(surface: SurfaceConfig, update: (patch: Partial<SurfaceConfig>) => void) {
  const before = useRef(surface);
  const touched = useRef(new Set<keyof SurfaceConfig>());
  return {
    /** For the field: spread it onto a NumberField. */
    field: {
      onFocus: () => {
        before.current = surface;
        touched.current = new Set();
      },
      onRevert: () => update(pickFields(before.current, touched.current)),
    },
    change: (patch: Partial<SurfaceConfig>) => {
      for (const key of Object.keys(patch)) touched.current.add(key as keyof SurfaceConfig);
      update(patch);
    },
  };
}
