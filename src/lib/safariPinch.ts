/** Safari's own event of a trackpad pinch; TypeScript does not know it. */
interface SafariGestureEvent extends Event {
  /** Relative to the start of the pinch. */
  scale: number;
  clientX: number;
  clientY: number;
}

export interface PinchStep {
  factor: number;
  clientX: number;
  clientY: number;
  /** The mouse buttons held down. */
  buttons: number;
}

const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;

/**
 * Safari reports a pinch with these events; unhandled, they zoom the page. Some versions send a wheel with Ctrl for
 * the same pinch too: the wheel handler skips it while `active`, so that the pinch does not count twice.
 * The events do not say which mouse buttons are down, so these are followed on `page`.
 */
export function listenSafariPinch(element: EventTarget, onStep: (step: PinchStep) => void, page: EventTarget = window) {
  /** The scale reached by the pinch in progress, null between pinches. */
  let scale: number | null = null;
  let buttons = 0;
  const onPointer = (e: Event) => {
    buttons = (e as PointerEvent).buttons;
  };
  // A release in another window is not reported
  const onBlur = () => {
    buttons = 0;
  };
  const onStart = (e: Event) => {
    e.preventDefault();
    scale = 1;
  };
  const onChange = (e: Event) => {
    e.preventDefault();
    const { scale: next, clientX, clientY } = e as SafariGestureEvent;
    if (!(next > 0)) return;
    onStep({ factor: next / (scale ?? 1), clientX, clientY, buttons });
    scale = next;
  };
  const onEnd = (e: Event) => {
    e.preventDefault();
    scale = null;
  };
  element.addEventListener('gesturestart', onStart);
  element.addEventListener('gesturechange', onChange);
  element.addEventListener('gestureend', onEnd);
  // Capture: a component that stops an event must not hide it from here
  for (const type of POINTER_EVENTS) page.addEventListener(type, onPointer, true);
  page.addEventListener('blur', onBlur);
  return {
    active: () => scale !== null,
    stop: () => {
      for (const type of POINTER_EVENTS) page.removeEventListener(type, onPointer, true);
      page.removeEventListener('blur', onBlur);
      element.removeEventListener('gesturestart', onStart);
      element.removeEventListener('gesturechange', onChange);
      element.removeEventListener('gestureend', onEnd);
    },
  };
}
