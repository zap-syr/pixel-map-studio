import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { firstEnabledIndex, lastEnabledIndex, nextEnabledIndex } from './listNav';
import Tooltip from './Tooltip';

export interface Segment<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Tooltip, useful when the label is short (also on a disabled segment, for example "Coming soon"). */
  tooltip?: string;
  /** Accessible name when the visible label is terse (for example "2" for "2 screens per page"). */
  ariaLabel?: string;
  /** Id of the panel this segment controls (tab semantics only). */
  controls?: string;
  /** Another label this segment can have: its width is reserved, so a change of the label moves nothing. */
  reserve?: string;
}

type Size = 'sm' | 'md' | 'lg';

interface SegmentedControlProps<T extends string> {
  value: T;
  options: ReadonlyArray<Segment<T>>;
  onChange: (value: T) => void;
  size?: Size;
  /** Stretch to the container; all segments get the same width. */
  fullWidth?: boolean;
  /** Content-sized control whose segments all share the width of the widest one. */
  equalWidth?: boolean;
  /** Stretch to the container, every segment as wide as its label asks for; as high as a normal control. */
  natural?: boolean;
  /** "radio" (default) for option toggles, "tab" for switching views. */
  semantics?: 'radio' | 'tab';
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

const SIZE_CLASS: Record<Size, string> = {
  // min-h: in compact density a segment still keeps a 24 px hit height (track grows if needed)
  sm: 'min-h-control-sm text-caption',
  md: 'min-h-control text-body',
  lg: 'min-h-control-lg text-title',
};

const SEGMENT_PADDING: Record<Size, string> = { sm: 'px-2.5', md: 'px-3.5', lg: 'px-4' };

/**
 * Pill segmented control: one thumb slides under the active segment. Radiogroup (or tablist) semantics with a
 * roving tabindex; arrow keys move and select. Segment width reserves the bold label so selecting never shifts it.
 */
export default function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  fullWidth = false,
  equalWidth = false,
  natural = false,
  semantics = 'radio',
  className = '',
  ...aria
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = useState<{ x: number; width: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  const activeIndex = options.findIndex((o) => o.value === value);
  const disabledFlags = options.map((o) => o.disabled === true);
  const tabStop = activeIndex >= 0 && !disabledFlags[activeIndex] ? activeIndex : firstEnabledIndex(disabledFlags);

  // Measure the active segment; re-measure when the track resizes (window, fonts, density switch)
  useLayoutEffect(() => {
    const measure = () => {
      const button = buttonRefs.current[activeIndex];
      setThumb(button ? { x: button.offsetLeft, width: button.offsetWidth } : null);
    };
    measure();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeIndex, options.length, size]);

  // No slide on the very first placement
  useLayoutEffect(() => {
    if (thumb && !animate) {
      const frame = requestAnimationFrame(() => setAnimate(true));
      return () => cancelAnimationFrame(frame);
    }
  }, [thumb, animate]);

  const select = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    buttonRefs.current[index]?.focus();
    if (option.value !== value) onChange(option.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = buttonRefs.current.findIndex((b) => b === document.activeElement);
    const current = from >= 0 ? from : activeIndex;
    let target = -1;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        target = nextEnabledIndex(disabledFlags, current, 1, true);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        target = nextEnabledIndex(disabledFlags, current, -1, true);
        break;
      case 'Home':
        target = firstEnabledIndex(disabledFlags);
        break;
      case 'End':
        target = lastEnabledIndex(disabledFlags);
        break;
      default:
        return;
    }
    e.preventDefault();
    if (target >= 0) select(target);
  };

  const layout = natural
    ? 'flex w-full min-h-control!'
    : fullWidth
      ? 'grid w-full auto-cols-fr grid-flow-col'
      : equalWidth
        ? 'inline-grid auto-cols-fr grid-flow-col'
        : 'inline-flex';
  const isTab = semantics === 'tab';

  return (
    <div
      ref={trackRef}
      role={isTab ? 'tablist' : 'radiogroup'}
      aria-label={aria['aria-label']}
      aria-labelledby={aria['aria-labelledby']}
      onKeyDown={onKeyDown}
      className={`relative ${layout} items-stretch gap-0.5 rounded-full border border-line bg-field p-[3px] ${SIZE_CLASS[size]} ${className}`}
    >
      {thumb && (
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-y-[3px] left-0 rounded-full bg-segment-thumb shadow-segment-thumb ${
            animate ? 'transition-[translate,width] duration-(--dur-2) ease-(--ease-out)' : ''
          }`}
          style={{ width: thumb.width, translate: `${thumb.x}px 0` }}
        />
      )}
      {options.map((o, i) => {
        const active = i === activeIndex;
        // A disabled button receives no pointer events, so with a tooltip the wrapper takes them instead
        const wrapped = o.tooltip !== undefined;
        const button = (
          <button
            key={o.value}
            ref={(node) => {
              buttonRefs.current[i] = node;
            }}
            type="button"
            role={isTab ? 'tab' : 'radio'}
            aria-checked={isTab ? undefined : active}
            aria-selected={isTab ? active : undefined}
            aria-controls={isTab ? o.controls : undefined}
            disabled={o.disabled}
            aria-label={o.ariaLabel}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => select(i)}
            className={`relative z-10 flex min-h-6 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium transition-colors duration-(--dur-1) disabled:cursor-not-allowed disabled:text-fg-disabled ${SEGMENT_PADDING[size]} ${
              active ? 'text-fg' : 'text-fg-muted hover:text-fg'
            } ${wrapped ? 'w-full disabled:pointer-events-none' : ''} ${natural ? 'flex-auto' : ''}`}
          >
            {o.icon}
            {/* The invisible bold copy reserves the width of the active (bold) label */}
            <span className="grid">
              <span className={`col-start-1 row-start-1 whitespace-nowrap ${active ? 'font-semibold' : ''}`}>{o.label}</span>
              <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-nowrap font-semibold">
                {o.label}
              </span>
              {o.reserve !== undefined && (
                <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-nowrap font-semibold">
                  {o.reserve}
                </span>
              )}
            </span>
          </button>
        );
        return o.tooltip === undefined ? (
          button
        ) : (
          // no-drag: inside the Electron title bar the wrapper must receive the pointer for the tooltip
          <Tooltip
            key={o.value}
            content={o.tooltip}
            side="bottom"
            passThrough
            className={`min-w-0 [-webkit-app-region:no-drag] ${o.disabled ? 'cursor-not-allowed' : ''}`}
          >
            {button}
          </Tooltip>
        );
      })}
    </div>
  );
}
