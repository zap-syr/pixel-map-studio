import { describe, expect, it } from 'vitest';
import { createArrivals } from './arrivals';

/** The answer of a file that was asked for is there. */
const answer = (file: ReturnType<ReturnType<typeof createArrivals<string>>['ask']>, name: string) => {
  if (file.stands()) file.arrive(name);
};

describe('files on their way', () => {
  it('lose to what replaces the project before they answer', () => {
    const arrivals = createArrivals<string>();
    const slow = arrivals.ask();
    // New, Open, a dropped project or closing the window
    arrivals.overtake(arrivals.mark());
    answer(slow, 'A');
    expect(arrivals.waiting()).toBeNull();
  });

  it('lose to it also once they wait for their turn', () => {
    const arrivals = createArrivals<string>();
    answer(arrivals.ask(), 'A');
    expect(arrivals.waiting()).toBe('A');
    arrivals.overtake(arrivals.mark());
    expect(arrivals.waiting()).toBeNull();
  });

  it('stay while nothing is replaced, and do not lose to what was done before them', () => {
    const arrivals = createArrivals<string>();
    const first = arrivals.ask();
    // New is pressed, and only answered after another file has been asked for
    const mark = arrivals.mark();
    const later = arrivals.ask();
    answer(later, 'B');
    arrivals.overtake(mark);
    expect(arrivals.waiting()).toBe('B');
    expect(first.stands()).toBe(false);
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
    expect(arrivals.waitingOrder()).toBe(fourth.order);
  });

  it('are not touched by an asking that finds nothing', () => {
    const arrivals = createArrivals<string>();
    const slow = arrivals.ask();
    arrivals.ask();
    answer(slow, 'A');
    expect(arrivals.waiting()).toBe('A');
  });

  it('keep their place when read again, until they are taken', () => {
    const arrivals = createArrivals<string>();
    const file = arrivals.ask();
    answer(file, 'A');
    arrivals.hold('A, read again');
    expect([arrivals.waiting(), arrivals.waitingOrder()]).toEqual(['A, read again', file.order]);
    arrivals.hold(null);
    arrivals.hold('A, too late');
    expect(arrivals.waiting()).toBeNull();
  });
});
