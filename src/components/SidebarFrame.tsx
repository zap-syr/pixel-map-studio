import type { ReactNode } from 'react';
import type { DomainId } from '../lib/domains';
import type { AppMode, ProjectionView } from '../types/app';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';

export const WORKSPACE_PANEL_ID = 'workspace-panel';

type View = AppMode | ProjectionView;

const SEGMENTS: Record<DomainId, ReadonlyArray<Segment<View>>> = {
  led: [
    { value: 'generator', label: 'Screens', controls: WORKSPACE_PANEL_ID },
    { value: 'canvas', label: 'Canvas', controls: WORKSPACE_PANEL_ID },
    { value: 'cabling', label: 'Cabling', controls: WORKSPACE_PANEL_ID },
    { value: 'outputs', label: 'Outputs', controls: WORKSPACE_PANEL_ID },
  ],
  projection: [
    { value: 'surfaces', label: 'Surfaces', controls: WORKSPACE_PANEL_ID },
    { value: 'projectors', label: 'Projectors', controls: WORKSPACE_PANEL_ID },
  ],
};

interface SidebarFrameProps {
  domain: DomainId;
  view: View;
  onViewChange: (view: View) => void;
  children: ReactNode;
}

/**
 * Left column shared by all views: the view switch of the domain is pinned on top (outside the scrolling
 * area) and the view's sidebar sits below it. The frame is never remounted when the view changes, so the
 * switch stays exactly where it is.
 */
export default function SidebarFrame({ domain, view, onViewChange, children }: SidebarFrameProps) {
  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="shrink-0 border-b border-line p-pad">
        <SegmentedControl
          fullWidth
          semantics="tab"
          value={view}
          options={SEGMENTS[domain]}
          onChange={onViewChange}
          aria-label="Workspace view"
          // Little side padding, so that four labels fit in both densities
          className="[&_button]:px-1"
        />
      </div>
      {/* Each view owns its scroll area, so only one scrollbar gutter is ever reserved */}
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </aside>
  );
}
