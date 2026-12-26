import { describe, expect, it } from 'vitest';
import { createArrivals } from './arrivals';

/** The answer of a file that was asked for is there. */
const answer = (file: ReturnType<ReturnType<typeof createArrivals<string>>['ask']>, name: string) => {
  if (file.stands()) file.arrive(name);
};

describe('files on their way', () => {
  it('lose to what the user does before they answer', () => {
    const arrivals = createArrivals<string>();
    // New, Open, a dropped file or closing the window
    const slow = arrivals.ask();
    arrivals.drop();
    answer(slow, 'A');
    expect(arrivals.waiting()).toBeNull();
  });

  it('lose to it also once they wait for their turn', () => {
    const arrivals = createArrivals<string>();
    answer(arrivals.ask(), 'A');
    expect(arrivals.waiting()).toBe('A');
    arrivals.drop();
    expect(arrivals.waiting()).toBeNull();
  });

  it('lose to one asked for later, whichever answers first', () => {
    const arrivals = createArrivals<string>();
    const first = arrivals.ask();
    const second = arrivals.ask();
    answer(second, 'B');
    answer(first, 'A');
    expect(arrivals.waiting()).toBe('B');
    const third = arrivals.ask();
    const fourth = arrivals.ask();
    answer(third, 'C');
    answer(fourth, 'D');
    expect(arrivals.waiting()).toBe('D');
  });

  it('are not touched by an asking that finds nothing', () => {
    const arrivals = createArrivals<string>();
    const slow = arrivals.ask();
    arrivals.ask();
    answer(slow, 'A');
    expect(arrivals.waiting()).toBe('A');
  });

  it('count again after what overtook the earlier ones', () => {
    const arrivals = createArrivals<string>();
    arrivals.drop();
    answer(arrivals.ask(), 'A');
    expect(arrivals.waiting()).toBe('A');
    arrivals.hold(null);
    expect(arrivals.waiting()).toBeNull();
  });
});
