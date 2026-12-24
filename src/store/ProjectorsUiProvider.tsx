import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { pruneIds, toggleId } from '../lib/checkedIds';
import { getProjectorKeys } from '../lib/projectorKeys';
import { NO_SIDEBAR_SCROLL, type SidebarScroll } from '../lib/sidebarScroll';
import {
  ProjectorsUiContext,
  type ProjectorsSectionId,
  type ProjectorsUiContextValue,
  type ProjectorsView,
} from './ProjectorsUiContext';
import { useSurfaces } from './useSurfaces';

/** Keeps the Projectors view UI state across view switches. */
export function ProjectorsUiProvider({ children }: { children: ReactNode }) {
  const { surfaces } = useSurfaces();
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [closedGroups, setClosedGroups] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Record<ProjectorsSectionId, boolean>>({ blend: false, lens: false });
  const listScroll = useRef<number | null>(null);
  const getListScroll = useCallback(() => listScroll.current, []);
  const setListScroll = useCallback((top: number) => {
    listScroll.current = top;
  }, []);
  const sidebarScroll = useRef(NO_SIDEBAR_SCROLL);
  const getSidebarScroll = useCallback(() => sidebarScroll.current, []);
  const setSidebarScroll = useCallback((scroll: SidebarScroll) => {
    sidebarScroll.current = scroll;
  }, []);
  const stageView = useRef<ProjectorsView | null>(null);
  const getStageView = useCallback(() => stageView.current, []);
  const setStageView = useCallback((view: ProjectorsView | null) => {
    stageView.current = view;
  }, []);

  // A projector that a smaller grid removed is dropped for good: it must not come back ticked
  const keys = useMemo(() => getProjectorKeys(surfaces), [surfaces]);
  const existing = pruneIds(checked, keys);
  if (existing !== checked) setChecked(existing);

  const value = useMemo<ProjectorsUiContextValue>(
    () => ({
      chosen,
      choose: (surfaceId, index) => setChosen((prev) => ({ ...prev, [surfaceId]: index })),
      checked: existing,
      setChecked,
      closedGroups,
      toggleGroup: (surfaceId) => setClosedGroups((prev) => toggleId(prev, surfaceId)),
      collapsed,
      toggleSection: (id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] })),
      getListScroll,
      setListScroll,
      getSidebarScroll,
      setSidebarScroll,
      getStageView,
      setStageView,
    }),
    [chosen, existing, closedGroups, collapsed, getListScroll, setListScroll, getSidebarScroll, setSidebarScroll, getStageView, setStageView],
  );

  return <ProjectorsUiContext.Provider value={value}>{children}</ProjectorsUiContext.Provider>;
}
