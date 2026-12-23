/** A canvas context stand-in that records the calls the drawing code makes; for tests only. */
export function recordingContext() {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const state: Record<string, unknown> = {};
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (text: string) => ({ width: text.length * 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return (...args: unknown[]) => {
          calls.push({ name: prop, args });
          return gradient;
        };
      }
      return (...args: unknown[]) => {
        calls.push({ name: prop, args });
      };
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      calls.push({ name: `set:${prop}`, args: [value] });
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const count = (name: string) => calls.filter((c) => c.name === name).length;
  const texts = () => calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0]));
  /** Every value the property was set to. */
  const values = (prop: string) => calls.filter((c) => c.name === `set:${prop}`).map((c) => c.args[0]);
  return { ctx, calls, count, texts, values };
}
