import { describe, expect, it } from 'vitest';
import { getCaptions, getReservedCaptions, type CaptionState } from './captions';
import { ZOOM_FOR_CIRCUITS_CAPTION, ZOOM_FOR_PORTS_CAPTION } from './text';

const FLAGS = [
  'power', 'backup', 'chains', 'hiddenLabels', 'gaps', 'hiddenLengths', 'edgeNumbers', 'unitLines', 'rear',
] as const;

const STATES = Array.from(
  { length: 2 ** FLAGS.length },
  (_, n) => Object.fromEntries(FLAGS.map((flag, i) => [flag, (n & (1 << i)) !== 0])) as unknown as CaptionState,
);

describe('the captions of the stage', () => {
  it('keeps room for everything a screen can say, in every mode, side and state of its chains', () => {
    for (const screen of [false, true].flatMap((gaps) => [false, true].map((units) => ({ gaps, units })))) {
      const [data, power] = getReservedCaptions(screen);
      // What this screen cannot show: gaps without removed panels, unit lines with one unit or in circuits
      const possible = STATES.filter(
        (s) => (screen.gaps || !s.gaps) && (screen.units || !s.unitLines) && !(s.power && s.unitLines),
      );
      for (const state of possible) {
        const reserved = (state.power ? power! : data!).lines;
        const lines = getCaptions(state);
        expect(lines.length).toBeLessThanOrEqual(reserved.length);
        // Each line has one in reserve that is as long, in the same order
        let at = 0;
        for (const { full } of lines) {
          while (at < reserved.length && reserved[at]!.full.length < full.length) at++;
          expect(at).toBeLessThan(reserved.length);
          at++;
        }
      }
    }
  });

  it('keeps no room for what a screen cannot say', () => {
    const plain = getReservedCaptions({ gaps: false, units: false }).map((stack) => stack.lines.length);
    const full = getReservedCaptions({ gaps: true, units: true }).map((stack) => stack.lines.length);
    expect(plain).toEqual([3, 3]);
    expect(full).toEqual([5, 4]);
  });

  it('adds the zoom hint to the line of the pills without a capital in the middle', () => {
    const state = Object.fromEntries(FLAGS.map((flag) => [flag, false])) as unknown as CaptionState;
    for (const power of [false, true]) {
      const [line] = getCaptions({ ...state, power, chains: true, hiddenLabels: true });
      expect(line!.short).toContain(`, ${(power ? ZOOM_FOR_CIRCUITS_CAPTION : ZOOM_FOR_PORTS_CAPTION).short}`);
      expect(line!.short.split(', ').at(-1)).toMatch(/^[a-z]/);
    }
  });
});
