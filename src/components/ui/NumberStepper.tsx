import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { BIG_STEP } from '../../lib/numberInput';

/** Press-and-hold: pause before the first repeat, then the pace of the repeats. */
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 80;

function StepButton({
  label,
  direction,
  disabled,
  onStep,
}: {
  label: string;
  direction: 1 | -1;
  disabled: boolean;
  onStep: (delta: number) => void;
}) {
  // A repeat must call the handler of the latest render, which knows the value of the previous step
  const latest = useRef(onStep);
  useLayoutEffect(() => {
    latest.current = onStep;
  });
  const stopRef = useRef<(() => void) | null>(null);
  const stop = useCallback(() => stopRef.current?.(), []);

  useEffect(() => stop, [stop]);
  // A disabled button gets no more pointer events, so the repeat ends here
  useEffect(() => {
    if (disabled) stop();
  }, [disabled, stop]);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || disabled) return;
    stop();
    const delta = direction * (e.shiftKey ? BIG_STEP : 1);
    latest.current(delta);
    let timer = window.setTimeout(function repeat() {
      latest.current(delta);
      timer = window.setTimeout(repeat, REPEAT_INTERVAL_MS);
    }, REPEAT_DELAY_MS);
    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      stopRef.current = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    stopRef.current = end;
  };

  const Icon = direction > 0 ? Plus : Minus;
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={disabled}
      aria-label={`${direction > 0 ? 'Increase' : 'Decrease'} ${label}`}
      // Keeps the focus (and the typed text) in the input
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // Only clicks without a pointer (assistive technology); a press was handled on pointer down
      onClick={(e) => {
        if (e.detail === 0) onStep(direction);
      }}
      className="flex w-6 cursor-pointer touch-none select-none items-center justify-center text-fg-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent"
    >
      <Icon size={14} aria-hidden />
    </button>
  );
}

interface NumberStepperProps {
  /** Name of the field, used in the button names. */
  label: string;
  onStep: (delta: number) => void;
  canDecrease: boolean;
  canIncrease: boolean;
  /** A message is shown in the field and takes the place of the buttons. */
  covered?: boolean;
}

/**
 * Minus and plus buttons inside the right edge of a number field. The field wrapper must be `relative` with the
 * `group/number` class; the buttons show while it is hovered or holds the focus. The input reserves their width
 * permanently, so showing them moves nothing.
 */
export default function NumberStepper({ label, onStep, canDecrease, canIncrease, covered = false }: NumberStepperProps) {
  return (
    <span
      className={`pointer-events-none absolute inset-y-px right-px flex overflow-hidden rounded-r-control-sm opacity-0 group-focus-within/number:pointer-events-auto group-focus-within/number:opacity-100 group-hover/number:pointer-events-auto group-hover/number:opacity-100 ${
        covered ? 'invisible' : ''
      }`}
    >
      <StepButton label={label} direction={-1} disabled={!canDecrease} onStep={onStep} />
      <StepButton label={label} direction={1} disabled={!canIncrease} onStep={onStep} />
    </span>
  );
}
