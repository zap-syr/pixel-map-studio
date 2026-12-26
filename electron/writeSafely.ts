/**
 * Writing a file so that it is never half written. Plain Node: the main process writes its own small files with it,
 * the process of the file calls those of the user.
 */
import { randomUUID } from 'node:crypto';
import { open, readlink, realpath, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** The file a path stands for: a link stays a link, what it points to is written, also when that is gone. */
async function targetOf(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    try {
      return resolve(dirname(path), await readlink(path));
    } catch {
      return path;
    }
  }
}

async function modeOf(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mode & 0o777;
  } catch {
    return null;
  }
}

/** Network shares, exFAT and the like may not have permissions or a flush; a full or failing disk still counts. */
const UNSUPPORTED = new Set(['EINVAL', 'ENOTSUP', 'ENOSYS', 'EPERM']);
const whereSupported = (step: Promise<void>) =>
  step.catch((err: NodeJS.ErrnoException) => {
    if (!UNSUPPORTED.has(err.code ?? '')) throw err;
  });

/**
 * Written next to the target first and flushed to the disk, so neither a failure nor a power cut leaves half a file
 * in place of a good one. A file keeps its mode; a read-only one is refused, as a rename would silently replace it.
 */
export async function writeSafely(path: string, data: Uint8Array): Promise<void> {
  const target = await targetOf(path);
  const mode = await modeOf(target);
  if (mode !== null && (mode & 0o200) === 0) throw Object.assign(new Error('The file is read-only'), { code: 'EACCES' });
  const temp = join(dirname(target), `.${randomUUID()}.tmp`);
  try {
    const file = await open(temp, 'wx');
    try {
      await file.writeFile(data);
      // Set on the open file: the one given to `open` is reduced by the umask
      if (mode !== null) await whereSupported(file.chmod(mode));
      await whereSupported(file.sync());
    } finally {
      await file.close();
    }
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}
