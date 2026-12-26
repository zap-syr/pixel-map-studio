/** The calls of the main process on the files of the user, with the other process stood in for. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFileCalls, type FileProcess } from './fileCalls.ts';
import { answer, type FileRequest } from './fileOps.ts';

vi.mock('electron', () => ({ utilityProcess: {} }));

/** A process that answers only when the test says so. */
function silentProcess() {
  const listeners = new Map<string, (reply?: unknown) => void>();
  const requests: FileRequest[] = [];
  const fake = {
    killed: false,
    postMessage: (message: unknown) => void requests.push(message as FileRequest),
    on: (event: string, listener: (reply?: unknown) => void) => void listeners.set(event, listener),
    kill: () => void (fake.killed = true),
    answer: (value: unknown, index = requests.length - 1) =>
      listeners.get('message')?.({ id: requests[index]!.id, value }),
    die: () => listeners.get('exit')?.(),
  };
  return fake;
}

function calls() {
  const made: ReturnType<typeof silentProcess>[] = [];
  const files = createFileCalls((): FileProcess => {
    made.push(silentProcess());
    return made.at(-1)!;
  });
  return { files, made };
}

afterEach(() => vi.useRealTimers());

describe('the calls on files of the user', () => {
  it('start one process with the first call and take each answer for its own call', async () => {
    const { files, made } = calls();
    expect(made).toHaveLength(0);
    const a = files.call('stat', 'a');
    const b = files.call('stat', 'b');
    expect(made).toHaveLength(1);
    made[0]!.answer('second', 1);
    made[0]!.answer('first', 0);
    expect(await Promise.all([a, b])).toEqual(['first', 'second']);
  });

  it('fail what a process that ended had not answered, and start another', async () => {
    const { files, made } = calls();
    const lost = files.call('read', 'a');
    made[0]!.die();
    await expect(lost).rejects.toMatchObject({ code: 'ENOWORKER' });
    const again = files.call('read', 'a');
    expect(made).toHaveLength(2);
    made[1]!.answer('data');
    expect(await again).toBe('data');
  });

  it('end the process for a quit, whatever it waits for, and start none after', async () => {
    const { files, made } = calls();
    const hanging = files.call('stat', '//server/share/a');
    expect(files.writing()).toBe(false);
    files.stop();
    expect(made[0]!.killed).toBe(true);
    await expect(hanging).rejects.toMatchObject({ code: 'ENOWORKER' });
    await expect(files.call('stat', 'b')).rejects.toMatchObject({ code: 'ENOWORKER' });
    expect(made).toHaveLength(1);
  });

  it('let a quit wait for a write, and only for so long', async () => {
    vi.useFakeTimers();
    const { files, made } = calls();
    const written = vi.fn();
    void files.call('write', 'a', new Uint8Array(1));
    // A look that is never answered holds no quit up
    void files.call('stat', 'b').catch(() => {});
    expect(files.writing()).toBe(true);
    void files.written(1000).then(written);
    made[0]!.answer(undefined, 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toHaveBeenCalledTimes(1);
    expect(files.writing()).toBe(false);

    const hanging = files.call('write', 'a', new Uint8Array(1)).catch(() => 'cut');
    void files.written(1000).then(written);
    await vi.advanceTimersByTimeAsync(999);
    expect(written).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(written).toHaveBeenCalledTimes(2);
    files.stop();
    expect(await hanging).toBe('cut');
    expect(files.writing()).toBe(false);
  });

  it('carry an error over with its code', async () => {
    const reply = await answer({ id: 7, op: 'stat', args: ['no/such/file'] });
    expect(reply).toMatchObject({ id: 7, error: { code: 'ENOENT' } });
  });
});
