import type { ReactNode } from 'react';
import type { AppMode } from '../types/app';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';

export const WORKSPACE_PANEL_ID = 'workspace-panel';

const MODE_SEGMENTS: ReadonlyArray<Segment<AppMode>> = [
  { value: 'generator', label: 'Screens', controls: WORKSPACE_PANEL_ID },
  { value: 'canvas', label: 'Canvas', controls: WORKSPACE_PANEL_ID },
];

interface SidebarFrameProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  children: ReactNode;
}

/**
 * Left column shared by both modes: the Screens | Canvas switch is pinned on top (outside the scrolling
 * area) and the mode's sidebar sits below it. The frame is never remounted when the mode changes, so the
 * switch stays exactly where it is.
 */
export default function SidebarFrame({ mode, onModeChange, children }: SidebarFrameProps) {
  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="shrink-0 border-b border-line p-pad">
        <SegmentedControl
          fullWidth
          semantics="tab"
          value={mode}
          options={MODE_SEGMENTS}
          onChange={onModeChange}
          aria-label="Workspace view"
        />
      </div>
      {/* Each view owns its scroll area, so only one scrollbar gutter is ever reserved */}
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </aside>
  );
}
