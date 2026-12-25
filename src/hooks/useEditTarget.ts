/** Tells the Edit menu what Duplicate, Delete and Select all do in the list or canvas that is on screen. */
import { useEffect, useRef } from 'react';
import type { EditTarget } from '../lib/editState';
import { addEditTarget, editTargetChanged } from '../store/editStore';

/** `row`: only for a focus of its own, which comes before the view (`resolve` returns null otherwise). */
export function useEditTarget(resolve: (focus: Element | null) => EditTarget | null, kind: 'view' | 'row' = 'view') {
  const latest = useRef(resolve);
  useEffect(() => {
    latest.current = resolve;
    editTargetChanged();
  });
  useEffect(() => addEditTarget((focus) => latest.current(focus), kind), [kind]);
}
