import { useCallback, useId, useLayoutEffect, type ReactNode } from 'react';
import type { SectionId } from '../../lib/cabling/ui';
import SidebarSectionHeader from '../SidebarSectionHeader';
import type { CablingViewProps } from './types';

interface CablingSectionProps extends Pick<CablingViewProps, 'ui' | 'onUiChange'> {
  id: SectionId;
  title: string;
  /** What the closed section says about itself. */
  summary?: string;
  /** Said also while the section is open. */
  note?: ReactNode;
  actions?: ReactNode;
  /** Open whatever was chosen: something in it is missing. */
  required?: boolean;
  children: ReactNode;
}

/** A section of the Cabling sidebar that can be closed. */
export default function CablingSection({
  id,
  title,
  summary,
  note,
  actions,
  required = false,
  ui,
  onUiChange,
  children,
}: CablingSectionProps) {
  const bodyId = useId();
  const collapsed = ui.collapsed[id] && !required;
  const setClosed = useCallback(
    (closed: boolean) =>
      onUiChange((current) => ({ ...current, collapsed: { ...current.collapsed, [id]: closed } })),
    [id, onUiChange],
  );
  // Else the section would close under the hands: the first digit typed into it already ends `required`
  const forcedOpen = required && ui.collapsed[id];
  useLayoutEffect(() => {
    if (forcedOpen) setClosed(false);
  }, [forcedOpen, setClosed]);
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <SidebarSectionHeader
        title={title}
        note={note ?? (collapsed ? summary : undefined)}
        actions={actions}
        collapse={{ collapsed, onToggle: () => setClosed(!collapsed), bodyId }}
      />
      {!collapsed && (
        <div id={bodyId} className="flex flex-col gap-field">
          {children}
        </div>
      )}
    </section>
  );
}
