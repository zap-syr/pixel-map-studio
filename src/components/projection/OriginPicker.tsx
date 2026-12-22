import { useId, useRef, type KeyboardEvent } from 'react';
import type { GridOrigin } from '../../types/surface';
import { labelClass } from '../ui/styles';
import Tooltip from '../ui/Tooltip';

const ORIGINS: ReadonlyArray<{ value: GridOrigin; label: string; place: string }> = [
  { value: 'tl', label: 'Top left', place: 'top-0.5 left-0.5' },
  { value: 'tr', label: 'Top right', place: 'top-0.5 right-0.5' },
  { value: 'c', label: 'Center', place: 'top-[calc(50%-14px)] left-[calc(50%-14px)]' },
  { value: 'bl', label: 'Bottom left', place: 'bottom-0.5 left-0.5' },
  { value: 'br', label: 'Bottom right', place: 'right-0.5 bottom-0.5' },
];

/** Where the grid starts and the meters are counted from: five radio buttons at their places on a small surface. */
export default function OriginPicker({ value, onChange }: { value: GridOrigin; onChange: (value: GridOrigin) => void }) {
  const labelId = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (index: number) => {
    const origin = ORIGINS[index];
    if (!origin) return;
    buttons.current[index]?.focus();
    onChange(origin.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const count = ORIGINS.length;
    const at = ORIGINS.findIndex((o) => o.value === value);
    const to = {
      ArrowRight: (at + 1) % count,
      ArrowDown: (at + 1) % count,
      ArrowLeft: (at - 1 + count) % count,
      ArrowUp: (at - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(to);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className={labelClass}>
        Origin
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="relative min-h-20 flex-1 rounded-control border border-field-line bg-field before:absolute before:inset-[15px] before:border before:border-popover"
      >
        {ORIGINS.map((origin, i) => {
          const checked = origin.value === value;
          return (
            <Tooltip key={origin.value} content={origin.label} passThrough className={`absolute! ${origin.place}`}>
              <button
                ref={(node) => {
                  buttons.current[i] = node;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={origin.label}
                tabIndex={checked ? 0 : -1}
                onClick={() => select(i)}
                className="group flex size-7 cursor-pointer items-center justify-center rounded-full focus-visible:outline-offset-[-4px]"
              >
                <span
                  aria-hidden
                  className={`size-3.5 rounded-full ${
                    checked
                      ? 'border-4 border-primary bg-white'
                      : 'border-[1.5px] border-control bg-field group-hover:border-control-hover'
                  }`}
                />
              </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
