import { TriangleAlert } from 'lucide-react';
import { AUTOSAVE_HINT } from '../lib/autosave';
import { useProject } from '../store/useProject';

/**
 * Non-blocking notice while the localStorage autosave fails (full quota, blocked storage). It floats over the
 * bottom-right corner, so it never moves the layout, and it disappears by itself once an autosave succeeds again.
 */
export default function AutosaveWarning() {
  const { autosaveWarning } = useProject();
  if (!autosaveWarning) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed right-3 bottom-3 z-40 flex max-w-sm items-start gap-2 rounded-panel border border-warning/40 bg-raised px-3 py-2 text-caption text-fg shadow-popover"
    >
      <TriangleAlert size={16} aria-hidden className="mt-px shrink-0 text-warning" />
      <p>
        <span className="font-medium">Autosave failed: </span>
        {autosaveWarning}. {AUTOSAVE_HINT}
      </p>
    </div>
  );
}
