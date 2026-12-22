import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface SidebarSectionHeaderProps {
  title: string;
  /** Pill after the title (for example the number of screens). */
  count?: number;
  /** Text after the title, for a state such as "3 selected" (quiet, not a pill). */
  note?: ReactNode;
  /** Right-aligned actions (quiet buttons). */
  actions?: ReactNode;
  /** Makes the title a toggle for the section body with `bodyId`. */
  collapse?: { collapsed: boolean; onToggle: () => void; bodyId: string };
}

/** Section header of the sidebar: 28 px high, 14 px semibold title, optional count pill, collapse chevron and actions. */
export default function SidebarSectionHeader({ title, count, note, actions, collapse }: SidebarSectionHeaderProps) {
  const heading = (
    <>
      {collapse && (
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 text-fg-muted transition-transform duration-(--dur-2) ${collapse.collapsed ? '-rotate-90' : ''}`}
        />
      )}
      <h2 className="shrink-0 text-title font-semibold whitespace-nowrap text-fg">{title}</h2>
      {count !== undefined && (
        <span className="inline-flex h-[18px] min-w-5 shrink-0 items-center justify-center rounded-full bg-raised px-1.5 text-caption text-fg-muted tabular">
          {count}
        </span>
      )}
      {note !== undefined && <span className="min-w-0 truncate text-caption text-fg-muted tabular">{note}</span>}
    </>
  );

  return (
    <div className="flex min-h-control-sm items-center justify-between gap-2">
      {collapse ? (
        <button
          type="button"
          onClick={collapse.onToggle}
          aria-expanded={!collapse.collapsed}
          aria-controls={collapse.bodyId}
          className="-ml-1 flex min-w-0 cursor-pointer items-center gap-1.5 rounded-control-sm px-1 py-0.5 text-left hover:bg-hover"
        >
          {heading}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-2">{heading}</div>
      )}
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}
