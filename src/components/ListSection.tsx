import type { ComponentPropsWithRef, ReactNode } from 'react';
import SidebarSectionHeader from './SidebarSectionHeader';
import Button from './ui/Button';
import Checkbox from './ui/Checkbox';

interface ListSectionProps {
  title: string;
  count: number;
  /** Icon buttons on the right of the header. */
  actions: ReactNode;
  selectAll: {
    checked: boolean;
    indeterminate: boolean;
    disabled?: boolean;
    onChange: () => void;
    /** Accessible name, says what "all" means. */
    label: string;
  };
  exportButton: {
    label: string;
    /** The longest possible label: it reserves the width, so the button never changes size. */
    widestLabel: string;
    loading?: boolean;
    disabled?: boolean;
    onClick: () => void;
  };
  /** Props of the list itself; its children are the rows. */
  listProps: ComponentPropsWithRef<'ul'>;
  children?: ReactNode;
}

/**
 * The list block at the top of both sidebars: header, "Select all" row and a list of fixed height. Screens and
 * Canvases share it so that nothing moves when the view is switched or items are added and removed.
 */
export default function ListSection({
  title,
  count,
  actions,
  selectAll,
  exportButton,
  listProps,
  children,
}: ListSectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <SidebarSectionHeader title={title} count={count} actions={actions} />

      <div className="flex min-h-control-sm items-center justify-between gap-2 pr-1">
        {/* pl-1 puts the 16 px box where the row checkboxes (centered in a 24 px slot) have theirs */}
        <div className="ml-2 flex">
          <Checkbox
            checked={selectAll.checked}
            indeterminate={selectAll.indeterminate}
            disabled={selectAll.disabled}
            onChange={selectAll.onChange}
            aria-label={selectAll.label}
            className="pl-1"
          >
            Select all
          </Checkbox>
        </div>
        <Button
          variant="ghost"
          size="sm"
          loading={exportButton.loading}
          disabled={exportButton.disabled}
          onClick={exportButton.onClick}
        >
          <span className="grid justify-items-center">
            <span aria-hidden className="invisible col-start-1 row-start-1 tabular">
              {exportButton.widestLabel}
            </span>
            <span className="col-start-1 row-start-1 tabular">{exportButton.label}</span>
          </span>
        </Button>
      </div>

      {/* The scrollbar sits in the section padding, so the rows end where the header actions end */}
      <ul {...listProps} className="scroll-stable -mr-(--scrollbar-w) flex h-list flex-col gap-0.5 pb-1">
        {children}
      </ul>
    </section>
  );
}
