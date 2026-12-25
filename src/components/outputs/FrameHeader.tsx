import { useRef } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import type { Rect } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';
import Menu from '../ui/Menu';
import Tooltip from '../ui/Tooltip';

/** Frames narrower than this leave out the refresh rate; more is needed beside a flag. */
const RATE_MIN_WIDTH = 190;
const RATE_MIN_WIDTH_FLAGGED = 260;
/** Below this a flag is its icon alone. */
const FLAG_TEXT_MIN_WIDTH = 200;

interface FrameHeaderProps {
  output: MediaOutput;
  /** Where the header is on the stage. */
  rect: Rect;
  /** What is wrong in the output, if anything. */
  flag: 'Outside' | 'Overlap' | null;
  first: boolean;
  last: boolean;
  onEdit: (anchor: HTMLElement) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}

/** Name and format above a frame, with the menu of the output. */
export default function FrameHeader({ output, rect, flag, first, last, onEdit, onMove, onRemove }: FrameHeaderProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const withRate = rect.width >= (flag ? RATE_MIN_WIDTH_FLAGGED : RATE_MIN_WIDTH);
  const format = `${output.width} x ${output.height}${withRate ? `, ${output.refreshHz} Hz` : ''}`;

  return (
    <div
      ref={ref}
      data-output-id={output.id}
      className="absolute flex items-center gap-2 text-caption whitespace-nowrap text-fg-muted tabular"
      style={{ left: rect.x, top: rect.y, width: Math.max(rect.width, 44), height: rect.height }}
    >
      <Tooltip content={output.name} onlyWhenTruncated className="min-w-4 shrink-0 max-w-[50%]">
        <span className="w-full min-w-0 truncate font-semibold text-fg">{output.name}</span>
      </Tooltip>
      <Tooltip content={`${output.width} x ${output.height}, ${output.refreshHz} Hz`} onlyWhenTruncated className="min-w-0">
        <span className="min-w-0 truncate">{format}</span>
      </Tooltip>
      {flag && (
        <span className="flex shrink-0 items-center gap-1.5 text-danger">
          <TriangleAlert size={14} aria-hidden />
          <span className={rect.width >= FLAG_TEXT_MIN_WIDTH ? '' : 'sr-only'}>{flag}</span>
        </span>
      )}
      <span className="ml-auto flex shrink-0">
        <Menu
          label={`Actions for ${output.name}`}
          className="size-5!"
          items={[
            {
              type: 'item',
              id: 'edit',
              label: 'Edit output',
              icon: <Pencil size={16} aria-hidden />,
              onSelect: () => ref.current && onEdit(ref.current),
            },
            { type: 'item', id: 'earlier', label: 'Move earlier', icon: <ArrowUp size={16} aria-hidden />, disabled: first, onSelect: () => onMove(-1) },
            { type: 'item', id: 'later', label: 'Move later', icon: <ArrowDown size={16} aria-hidden />, disabled: last, onSelect: () => onMove(1) },
            { type: 'separator', id: 'sep' },
            { type: 'item', id: 'remove', label: 'Remove output', icon: <Trash2 size={16} aria-hidden />, danger: true, onSelect: onRemove },
          ]}
        />
      </span>
    </div>
  );
}
