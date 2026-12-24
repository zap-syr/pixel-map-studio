import { useLayoutEffect, useRef, type UIEvent } from 'react';
import { getRestoredTop, type SidebarScroll } from '../lib/sidebarScroll';
import { useProject } from '../store/useProject';

/**
 * Scroll of a sidebar column: put back, before the first paint, where it was before a view switch. Returns the
 * `scrollRef` and `onScroll` of SectionedSidebar.
 */
export function useSidebarScroll(getScroll: () => SidebarScroll, setScroll: (scroll: SidebarScroll) => void) {
  const { projectEpoch } = useProject();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = getRestoredTop(getScroll(), projectEpoch);
  }, [getScroll, projectEpoch]);

  const onScroll = (e: UIEvent<HTMLDivElement>) => setScroll({ epoch: projectEpoch, top: e.currentTarget.scrollTop });

  return { scrollRef, onScroll };
}
