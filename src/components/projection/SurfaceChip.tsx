import type { ReactNode } from 'react';
import { getColorChoice } from '../../lib/surfaceFields';
import type { SurfaceConfig } from '../../types/surface';
import ThemeSwatch from '../ThemeSwatch';
import Tooltip from '../ui/Tooltip';

interface SurfaceChipProps {
  surface: SurfaceConfig;
  /** Text of the tooltip. */
  title: string;
  /** Wider for a text such as "3 surfaces selected". */
  wide?: boolean;
  children: ReactNode;
}

/** Color and name of the edited surface, in a section header. */
export default function SurfaceChip({ surface, title, wide = false, children }: SurfaceChipProps) {
  return (
    <Tooltip content={title} side="bottom" className="min-w-0" passThrough>
      <span className={`inline-flex min-w-0 items-center gap-1.5 text-fg ${wide ? 'max-w-56' : 'max-w-40'}`}>
        <ThemeSwatch theme={getColorChoice(surface)} />
        <span className="min-w-0 truncate">{children}</span>
      </span>
    </Tooltip>
  );
}
