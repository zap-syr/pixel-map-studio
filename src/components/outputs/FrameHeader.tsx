import { useRef } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { fitFrameHeader } from '../../lib/outputMap/header';
import type { Rect } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';
import Menu from '../ui/Menu';
import Tooltip from '../ui/Tooltip';
import { useHeaderWidths } from './useHeaderWidths';

interface FrameHeaderProps {
  output: MediaOutput;
  /** Where the header is on the stage. */
  rect: Rect;
  /** Room beside the frame that a header too narrow for its name may reach into, stage px. */
  spill: number;
  /** What is wrong in the output, if anything. */
  flag: 'Outside' | 'Overlap' | null;
  first: boolean;
  last: boolean;
  onEdit: (anchor: HTMLElement) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}

/** Name and format above a frame, with the menu of the output. */
export default function FrameHeader({
  output,
  rect,
  spill,
  flag,
  first,
  last,
  onEdit,
  onMove,
  onRemove,
}: FrameHeaderProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const size = `${output.width} x ${output.height}`;
  const full = `${size}, ${output.refreshHz} Hz`;
  const widths = useHeaderWidths(output.name, size, full, flag ?? '');
  // Nothing but the name before the first layout, which is before the first paint
  const fit = widths && fitFrameHeader(rect.width, spill, widths);
  const shownSize = fit?.size ? (fit.size === 'rate' ? full : size) : null;
  const over = fit?.menu === 'over';

  return (
    <div
      ref={ref}
      data-output-id={output.id}
      className="group absolute flex items-center text-caption whitespace-nowrap text-fg-muted tabular"
      style={{ left: rect.x, top: rect.y, width: fit?.width ?? rect.width, height: rect.height }}
    >
      <span className="flex min-w-0 flex-1 items-center" style={{ gap: fit?.gap }}>
        {/* With the size left out, the tooltip of the name says it */}
        <Tooltip
          content={shownSize ? output.name : `${output.name}: ${full}`}
          onlyWhenTruncated={shownSize !== null}
          className="min-w-0 shrink"
        >
          <span className="w-full min-w-0 truncate font-semibold text-fg">{output.name}</span>
        </Tooltip>
        {shownSize && (
          // Says the rate where it is left out
          <Tooltip content={full} onlyWhenTruncated={fit?.size === 'rate'} className="shrink-0">
            <span>{shownSize}</span>
          </Tooltip>
        )}
        {flag &&
          (fit?.flag ? (
            <span className="flex shrink-0 items-center gap-1.5 text-danger">
              <TriangleAlert size={14} aria-hidden />
              <span className={fit.flag === 'text' ? '' : 'sr-only'}>{flag}</span>
            </span>
          ) : (
            <span className="sr-only">{flag}</span>
          ))}
      </span>
      <span
        className={
          over
            ? 'absolute right-0 flex rounded-control-sm bg-app opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100'
            : 'flex shrink-0'
        }
      >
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
