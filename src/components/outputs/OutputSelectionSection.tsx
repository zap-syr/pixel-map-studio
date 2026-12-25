import { RotateCw, Scissors, X } from 'lucide-react';
import { MAX_POSITION_PX } from '../../lib/canvasCalc';
import { findPlacedSlices, getSliceTitle } from '../../lib/outputMap/geometry';
import { formatCount } from '../../lib/names';
import { MAX_MAP_SLICES, SLICE_LIMIT_MESSAGE, countSlices } from '../../lib/outputMap/formats';
import { useOutputs } from '../../store/useOutputs';
import { useOutputsUi } from '../../store/useOutputsUi';
import { usePatterns } from '../../store/usePatterns';
import PositionField from '../canvas/PositionField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import IconButton from '../ui/IconButton';
import Tooltip from '../ui/Tooltip';

/**
 * Selection section: the selected slice, its position in its output and the actions on it. Always rendered
 * (disabled when there is nothing to act on), so the sidebar never jumps.
 */
export default function OutputSelectionSection() {
  const { patterns } = usePatterns();
  const { activeMap, selectedSliceIds, rotate, removeSlices, setPosition, moveSlices } = useOutputs();
  const { openSplit } = useOutputsUi();

  const selected = activeMap ? findPlacedSlices(activeMap, patterns, selectedSliceIds) : [];
  const [first] = selected;
  // One position can be shown and typed only for one slice
  const single = selected.length === 1 ? first : undefined;
  const ids = selected.map((s) => s.slice.id);

  let title = 'Nothing selected';
  if (single) title = getSliceTitle(single.span, single.pattern);
  else if (selected.length > 1) title = formatCount(selected.length, 'slice');
  const size = single ? `${single.rect.width} x ${single.rect.height} px` : '';
  const hint = selected.length === 0 ? 'Click a slice' : size;
  const titleClass = `min-w-0 truncate text-body font-medium ${first ? 'text-fg' : 'text-fg-muted'}`;
  const splittable = single !== undefined && (single.span.cols > 1 || single.span.rows > 1);
  // A split adds a slice
  const slicesFull = activeMap !== null && countSlices(activeMap) >= MAX_MAP_SLICES;

  const actions = (
    <>
      <IconButton
        label="Rotate by 90 degrees"
        shortcut="R"
        icon={<RotateCw size={16} aria-hidden />}
        disabled={!first}
        onClick={() => rotate(ids)}
      />
      <IconButton
        label={splittable && slicesFull ? SLICE_LIMIT_MESSAGE : 'Split'}
        icon={<Scissors size={16} aria-hidden />}
        disabled={!splittable || slicesFull}
        onClick={() => single && openSplit({ sliceId: single.slice.id })}
      />
      <IconButton
        label="Remove from output"
        shortcut="Del"
        icon={<X size={16} aria-hidden />}
        disabled={!first}
        onClick={() => removeSlices(ids)}
        danger
      />
    </>
  );

  return (
    <section aria-label="Selection" className="flex shrink-0 flex-col gap-2 border-t border-line px-pad py-3 short:gap-1 short:py-2">
      <div className="flex flex-col gap-2 short:gap-0">
        {/* In short windows the name joins the header line, which leaves the library one row more */}
        <SidebarSectionHeader
          title="Selection"
          note={<span className={`hidden short:inline ${titleClass}`}>{title}</span>}
          actions={actions}
        />
        <div className="flex min-w-0 items-baseline justify-between gap-2 short:hidden">
          <Tooltip content={first ? title : ''} onlyWhenTruncated className="min-w-0">
            <span className={titleClass}>{title}</span>
          </Tooltip>
          <p className="shrink-0 text-caption text-fg-subtle tabular">{hint}</p>
        </div>
      </div>

      <fieldset disabled={!single} className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 w-full p-0 text-caption font-medium text-fg-muted">
          <span className="flex justify-between gap-2">
            <span className="min-w-0 truncate">Position in {single ? single.output.name : 'the output'}</span>
            <span className="hidden shrink-0 font-normal text-fg-subtle tabular short:inline">{size}</span>
          </span>
        </legend>
        {/* Keyed by the slice: a half-typed value never lands on another one */}
        <div key={single?.slice.id ?? ''} className="grid grid-cols-2 gap-field">
          <PositionField
            label="X"
            min={-MAX_POSITION_PX}
            value={single?.rect.x ?? 0}
            position={single?.rect.x ?? 0}
            disabled={!single}
            onCommit={(x) => single && setPosition(single.slice.id, { x })}
            onNudge={(dx) => single && moveSlices([single.slice.id], dx, 0)}
          />
          <PositionField
            label="Y"
            min={-MAX_POSITION_PX}
            value={single?.rect.y ?? 0}
            position={single?.rect.y ?? 0}
            disabled={!single}
            onCommit={(y) => single && setPosition(single.slice.id, { y })}
            onNudge={(dy) => single && moveSlices([single.slice.id], 0, dy)}
          />
        </div>
      </fieldset>
    </section>
  );
}
