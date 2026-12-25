import { useState, type MouseEvent } from 'react';
import { ChevronDown, Copy, Pencil, Trash2 } from 'lucide-react';
import {
  CONTENT_KINDS,
  getDomainKinds,
  summarizeContent,
  toggleContentKinds,
  toggleContentRow,
  type ContentKind,
  type ContentRow,
  type ContentRows,
  type ContentSelection,
} from '../lib/pdfContent';
import type { DomainId } from '../lib/domains';
import Checkbox from './ui/Checkbox';
import Menu from './ui/Menu';
import Tooltip from './ui/Tooltip';

const TITLES: Record<ContentKind, string> = {
  screens: 'Screens',
  canvases: 'Canvases',
  outputs: 'Output maps',
  surfaces: 'Surfaces',
  pages: 'Custom pages',
};

const rowClass = 'flex min-h-row items-center gap-2 rounded-control pr-2 transition-colors duration-(--dur-1)';
const rowFill = (selected: boolean) => (selected ? 'bg-selected' : 'hover:bg-hover');

/** What the menu of a custom page row does. */
export interface PageRowActions {
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

interface PdfContentListProps {
  rows: ContentRows;
  selection: ContentSelection;
  onChange: (selection: ContentSelection) => void;
  /** The domain the dialog was opened from: its sections start expanded. */
  domain: DomainId;
  pageActions: PageRowActions;
}

/**
 * The content of the document in one box. Its height follows the window only, never what is expanded or
 * selected, so nothing below it moves.
 */
export default function PdfContentList({ rows, selection, onChange, domain, pageActions }: PdfContentListProps) {
  const [open, setOpen] = useState<ReadonlySet<ContentKind>>(() => new Set(getDomainKinds(domain)));
  const all = summarizeContent(rows, selection);

  const toggleOpen = (kind: ContentKind) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });

  // A double click on the row, not on its menu, edits the page
  const editOnDoubleClick = (e: MouseEvent, id: string) => {
    if (e.target instanceof Element && !e.target.closest('button, [role="menu"]')) pageActions.onEdit(id);
  };

  const renderRow = (kind: ContentKind, row: ContentRow) => {
    const checked = !row.disabled && selection[kind].includes(row.id);
    const page = kind === 'pages';
    return (
      // pl-3, like "Select all": the box sits where the textless one of a projector row does
      <li
        key={row.id}
        data-page-row={page ? row.id : undefined}
        onDoubleClick={page ? (e) => editOnDoubleClick(e, row.id) : undefined}
        className={`${rowClass} pl-3 ${page ? 'pr-1!' : ''} ${row.disabled ? '' : rowFill(checked)}`}
      >
        <Tooltip content={row.label} onlyWhenTruncated className="min-w-0 flex-1">
          {/* The whole row is the label, so the name toggles and there is one tab stop */}
          <Checkbox
            checked={checked}
            disabled={row.disabled}
            onChange={() => onChange(toggleContentRow(selection, kind, row.id))}
            className="min-h-row w-full! [&>span:last-child]:flex-1"
          >
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{row.label}</span>{' '}
              <span
                className={`shrink-0 text-caption tabular ${
                  row.warning ? 'text-warning' : checked ? 'text-fg-muted' : 'text-fg-subtle'
                }`}
              >
                {row.meta}
              </span>
            </span>
          </Checkbox>
        </Tooltip>
        {page && (
          <Menu
            label={`Actions for ${row.label}`}
            items={[
              {
                type: 'item',
                id: 'edit',
                label: 'Edit',
                icon: <Pencil size={16} aria-hidden />,
                onSelect: () => pageActions.onEdit(row.id),
              },
              {
                type: 'item',
                id: 'duplicate',
                label: 'Duplicate',
                icon: <Copy size={16} aria-hidden />,
                onSelect: () => pageActions.onDuplicate(row.id),
              },
              { type: 'separator', id: 'separator' },
              {
                type: 'item',
                id: 'delete',
                label: 'Delete',
                icon: <Trash2 size={16} aria-hidden />,
                danger: true,
                onSelect: () => pageActions.onDelete(row.id),
              },
            ]}
          />
        )}
      </li>
    );
  };

  const renderSection = (kind: ContentKind) => {
    const summary = summarizeContent(rows, selection, [kind]);
    const expanded = open.has(kind);
    const title = TITLES[kind];
    const listId = `pdf-content-${kind}`;
    return (
      <li key={kind}>
        <div className={`${rowClass} pl-2 ${rowFill(summary.checked)}`}>
          <Checkbox
            checked={summary.checked}
            indeterminate={summary.indeterminate}
            disabled={summary.total === 0}
            onChange={() => onChange(toggleContentKinds(rows, selection, [kind]))}
            aria-label={`Select all ${title.toLowerCase()}`}
          />
          <button
            type="button"
            onClick={() => toggleOpen(kind)}
            aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            // -mx-1 px-1, as in ListRow: the inset focus ring stands clear of the count
            className="-mx-1 flex min-h-row min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 text-left text-body font-medium text-fg focus-visible:outline-offset-[-2px]"
          >
            {/* The box of an icon button, like the chevron of the projector groups */}
            <span aria-hidden className="inline-flex size-icon-btn shrink-0 items-center justify-center text-fg-muted">
              <ChevronDown
                size={16}
                className={`transition-transform duration-(--dur-2) ${expanded ? '' : '-rotate-90'}`}
              />
            </span>
            <span className="min-w-0 flex-1 truncate">{title}</span>{' '}
            <span
              className={`shrink-0 text-caption tabular ${summary.selected > 0 ? 'text-fg-muted' : 'text-fg-subtle'}`}
            >
              {summary.selected}/{summary.total}
            </span>
          </button>
        </div>
        {expanded && (
          <ul
            id={listId}
            aria-label={title}
            className="mt-0.5 ml-4 flex flex-col gap-0.5 border-l border-line pl-1"
          >
            {rows[kind].map((row) => renderRow(kind, row))}
          </ul>
        )}
      </li>
    );
  };

  return (
    // Room for "Select all" and up to nine rows; less in a short window, so that "Page layout" stays in view
    <div className="flex h-[clamp(calc(var(--row-h)*5+40px),calc(100vh-392px),calc(var(--row-h)*10+40px))] shrink-0 flex-col rounded-control border border-line bg-field">
      {/* The right padding matches the scrollbar gutter of the list, so the rows are equally wide */}
      <div className="border-b border-line py-1 pr-(--scrollbar-w) pl-1">
        {/* pl-3: a box with a label sits 4 px left of the textless ones below */}
        <div className={`${rowClass} pl-3 hover:bg-hover`}>
          <Checkbox
            checked={all.checked}
            indeterminate={all.indeterminate}
            disabled={all.total === 0}
            onChange={() => onChange(toggleContentKinds(rows, selection))}
            className="min-h-row w-full! [&>span:last-child]:flex-1"
          >
            Select all
          </Checkbox>
        </div>
      </div>
      <ul className="scroll-stable flex min-h-0 flex-1 flex-col gap-0.5 py-1 pl-1">
        {/* A project without output maps has no section of them */}
        {CONTENT_KINDS.filter((kind) => kind !== 'outputs' || rows.outputs.length > 0).map(renderSection)}
      </ul>
    </div>
  );
}
