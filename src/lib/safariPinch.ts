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
}

/**
 * Safari reports a pinch with these events; unhandled, they zoom the page. Some versions send a wheel with Ctrl for
 * the same pinch too: the wheel handler skips it while `active`, so that the pinch does not count twice.
 */
export function listenSafariPinch(element: HTMLElement, onStep: (step: PinchStep) => void) {
  /** The scale reached by the pinch in progress, null between pinches. */
  let scale: number | null = null;
  const onStart = (e: Event) => {
    e.preventDefault();
    scale = 1;
  };
  const onChange = (e: Event) => {
    e.preventDefault();
    const { scale: next, clientX, clientY } = e as SafariGestureEvent;
    if (!(next > 0)) return;
    onStep({ factor: next / (scale ?? 1), clientX, clientY });
    scale = next;
  };
  const onEnd = (e: Event) => {
    e.preventDefault();
    scale = null;
  };
  element.addEventListener('gesturestart', onStart);
  element.addEventListener('gesturechange', onChange);
  element.addEventListener('gestureend', onEnd);
  return {
    active: () => scale !== null,
    stop: () => {
      element.removeEventListener('gesturestart', onStart);
      element.removeEventListener('gesturechange', onChange);
      element.removeEventListener('gestureend', onEnd);
    },
  };
}
