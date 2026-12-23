import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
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
import Tooltip from './ui/Tooltip';

const TITLES: Record<ContentKind, string> = { screens: 'Screens', canvases: 'Canvases', surfaces: 'Surfaces' };

const rowClass = 'flex min-h-row items-center gap-2 rounded-control pr-2 transition-colors duration-(--dur-1)';
const rowFill = (selected: boolean) => (selected ? 'bg-selected' : 'hover:bg-hover');

interface PdfContentListProps {
  rows: ContentRows;
  selection: ContentSelection;
  onChange: (selection: ContentSelection) => void;
  /** The domain the dialog was opened from: its sections start expanded. */
  domain: DomainId;
}

/**
 * Screens, canvases and surfaces of the document in one box. Its height follows the window only, never what is
 * expanded or selected, so nothing below it moves.
 */
export default function PdfContentList({ rows, selection, onChange, domain }: PdfContentListProps) {
  const [open, setOpen] = useState<ReadonlySet<ContentKind>>(() => new Set(getDomainKinds(domain)));
  const all = summarizeContent(rows, selection);

  const toggleOpen = (kind: ContentKind) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });

  const renderRow = (kind: ContentKind, row: ContentRow) => {
    const checked = !row.disabled && selection[kind].includes(row.id);
    return (
      // pl-3, like "Select all": the box sits where the textless one of a projector row does
      <li key={row.id} className={`${rowClass} pl-3 ${row.disabled ? '' : rowFill(checked)}`}>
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
                  checked ? 'text-fg-muted' : 'text-fg-subtle'
                }`}
              >
                {row.meta}
              </span>
            </span>
          </Checkbox>
        </Tooltip>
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
        {CONTENT_KINDS.map(renderSection)}
      </ul>
    </div>
  );
}
