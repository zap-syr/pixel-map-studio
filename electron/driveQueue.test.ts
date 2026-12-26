import { describe, expect, it, vi } from 'vitest';
import { createDriveQueue, rootOf, troubleOf } from './driveQueue.ts';

const error = (code: string) => Object.assign(new Error(code), { code });

/** A call on a drive that answers only when the test says so. */
function drive() {
  let answer: (result: { value: string; lost: boolean }) => void = () => {};
  const work = vi.fn(
    () =>
      new Promise<{ value: string; lost: boolean }>((resolve) => {
        answer = resolve;
      }),
  );
  return { work, answer: (value: string, lost = false) => answer({ value, lost }) };
}

/** A promise that has been resolved runs on within a few turns. */
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the calls on drives that may not answer', () => {
  it('tells what an error says about a file', () => {
    expect(['ENOENT', 'ENOTDIR'].map((code) => troubleOf(error(code)))).toEqual(['gone', 'gone']);
    expect(['UNKNOWN', 'ETIMEDOUT', 'ENETUNREACH'].map((code) => troubleOf(error(code)))).toEqual([
      'unreachable',
      'unreachable',
      'unreachable',
    ]);
    expect(troubleOf(error('EACCES'))).toBeUndefined();
    expect(troubleOf(error('EBUSY'))).toBeUndefined();
  });

  it('takes a server, a drive or a volume as what stops answering', () => {
    expect(rootOf('\\\\Server\\Share\\a\\b.smstudio', true)).toBe('\\\\server');
    expect(rootOf('//server/other/b.smstudio', true)).toBe('\\\\server');
    expect(rootOf('D:\\Tours\\b.smstudio', true)).toBe('d:\\');
    expect(rootOf('/Volumes/Tour/b.smstudio', false)).toBe('/volumes/tour');
    expect(rootOf('/Users/a/b.smstudio', false)).toBe('/');
  });

  it('asks once for the same, however often it is asked meanwhile', async () => {
    const ask = createDriveQueue();
    const file = drive();
    const task = { key: 'open a', root: 'a', work: file.work, lost: () => 'lost' };
    const answers = [ask(task), ask(task), ask(task)];
    expect(file.work).toHaveBeenCalledTimes(1);
    file.answer('there');
    expect(await Promise.all(answers)).toEqual(['there', 'there', 'there']);
    // Once answered it is asked anew
    void ask(task);
    expect(file.work).toHaveBeenCalledTimes(2);
  });

  it('makes two calls at most at a time, one of them a look of the menu', () => {
    const ask = createDriveQueue();
    const looks = [drive(), drive()];
    const opens = [drive(), drive()];
    looks.forEach((look, i) => void ask({ key: `look ${i}`, root: `l${i}`, check: true, work: look.work, lost: () => '' }));
    opens.forEach((open, i) => void ask({ key: `open ${i}`, root: `o${i}`, work: open.work, lost: () => '' }));
    const calls = () => [...looks, ...opens].map((call) => call.work.mock.calls.length);
    // The second look waits, and leaves its place to what the user asks for
    expect(calls()).toEqual([1, 0, 1, 0]);
  });

  it('gives a place that is free to what the user asked for, before the looks', async () => {
    const ask = createDriveQueue();
    const [first, look, share, open] = [drive(), drive(), drive(), drive()];
    void ask({ key: '1', root: 'a', work: first.work, lost: () => '' });
    void ask({ key: '2', root: 'b', work: share.work, lost: () => '' });
    void ask({ key: '3', root: 'c', check: true, work: look.work, lost: () => '' });
    void ask({ key: '4', root: 'd', work: open.work, lost: () => '' });
    first.answer('there');
    await turn();
    expect(open.work).toHaveBeenCalled();
    expect(look.work).not.toHaveBeenCalled();
  });

  it('makes one call at a time of a root', async () => {
    const ask = createDriveQueue();
    const [first, second] = [drive(), drive()];
    void ask({ key: '1', root: '\\\\server', work: first.work, lost: () => '' });
    void ask({ key: '2', root: '\\\\server', work: second.work, lost: () => '' });
    expect(second.work).not.toHaveBeenCalled();
    first.answer('there');
    await turn();
    expect(second.work).toHaveBeenCalled();
  });

  it('does not ask a drive again that did not answer', async () => {
    let time = 0;
    const ask = createDriveQueue(2, () => time);
    const [first, second] = [drive(), drive()];
    const one = ask({ key: '1', root: '\\\\server', work: first.work, lost: () => 'lost 1' });
    const two = ask({ key: '2', root: '\\\\server', work: second.work, lost: () => 'lost 2' });
    // A server that is off
    time = 21_000;
    first.answer('unreachable', true);
    expect(await Promise.all([one, two])).toEqual(['unreachable', 'lost 2']);
    expect(second.work).not.toHaveBeenCalled();
  });

  it('asks it again where the failure came at once, as of a share that a server does not have', async () => {
    let time = 0;
    const ask = createDriveQueue(2, () => time);
    const [first, second] = [drive(), drive()];
    const one = ask({ key: '1', root: '\\\\server', work: first.work, lost: () => 'lost 1' });
    const two = ask({ key: '2', root: '\\\\server', work: second.work, lost: () => 'lost 2' });
    time = 1;
    first.answer('no such share', true);
    await turn();
    second.answer('there');
    expect(await Promise.all([one, two])).toEqual(['no such share', 'there']);
  });

  it('frees the place of a call that fails', async () => {
    const ask = createDriveQueue(1);
    const failed = ask({ key: '1', root: 'a', work: () => Promise.reject(error('EPERM')), lost: () => '' });
    const next = drive();
    void ask({ key: '2', root: 'a', work: next.work, lost: () => '' });
    await expect(failed).rejects.toThrow('EPERM');
    await turn();
    expect(next.work).toHaveBeenCalled();
  });
});
