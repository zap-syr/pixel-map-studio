import type { RefObject } from 'react';
import { getSplitRange, type Split, type SplitAxis } from '../../lib/outputMap/edit';
import { getScreenLabel, getSpanRect, type PlacedSlice } from '../../lib/outputMap/geometry';
import NumberField from '../NumberField';
import Button from '../ui/Button';
import SegmentedControl from '../ui/SegmentedControl';
import StagePopover from './StagePopover';

interface SplitPopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  placed: PlacedSlice;
  split: Split;
  /** Another direction, which takes its own default line. */
  onAxis: (axis: SplitAxis) => void;
  onAfter: (after: number) => void;
  onApply: () => void;
  onClose: () => void;
}

/** "Two slices of 3840 x 1920 px." or both sizes when they differ. */
function describeParts({ span, pattern }: PlacedSlice, split: Split): string {
  const column = split.axis === 'column';
  const first = split.after - (column ? span.col : span.row) + 1;
  const sizes = [first, (column ? span.cols : span.rows) - first].map((lines) => {
    const { width, height } = getSpanRect(column ? { ...span, cols: lines } : { ...span, rows: lines }, pattern);
    return `${width} x ${height}`;
  });
  return sizes[0] === sizes[1] ? `Two slices of ${sizes[0]} px.` : `Slices of ${sizes[0]} and ${sizes[1]} px.`;
}

/** Where to cut a slice: between columns or between rows, on the panel edges. */
export default function SplitPopover({ anchorRef, placed, split, onAxis, onAfter, onApply, onClose }: SplitPopoverProps) {
  const range = getSplitRange(placed.span, split.axis);
  if (!range) return null;
  return (
    <StagePopover anchorRef={anchorRef} label="Split slice" onClose={onClose}>
      <div
        className="flex w-64 flex-col gap-3"
        onKeyDown={(e) => {
          // Enter on a button presses that button; on a chosen direction it has nothing to press, so it splits
          const press = e.target instanceof HTMLButtonElement && e.target.role !== 'radio';
          if (e.key !== 'Enter' || e.repeat || press) return;
          if (e.target instanceof HTMLInputElement && e.target.getAttribute('aria-invalid') === 'true') return;
          e.preventDefault();
          onApply();
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 truncate text-body font-semibold text-fg">Split {getScreenLabel(placed.pattern)}</h2>
          <SegmentedControl
            size="sm"
            aria-label="Split direction"
            value={split.axis}
            onChange={onAxis}
            options={[
              { value: 'column', label: 'Columns', disabled: !getSplitRange(placed.span, 'column') },
              { value: 'row', label: 'Rows', disabled: !getSplitRange(placed.span, 'row') },
            ]}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-caption font-medium text-fg-muted">After {split.axis}</span>
          <div className="w-24" data-autofocus>
            <NumberField
              label={`After ${split.axis}`}
              labelHidden
              value={split.after}
              onChange={onAfter}
              min={range.min}
              max={range.max}
            />
          </div>
        </div>
        <p className="text-caption text-fg-muted tabular">{describeParts(placed, split)}</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" onClick={onApply}>
            Split
          </Button>
        </div>
      </div>
    </StagePopover>
  );
}
