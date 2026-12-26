/**
 * What the process of the file calls does with the files of the user, and the form of the messages. Plain Node,
 * without Electron.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { writeSafely } from './writeSafely.ts';

const OPS = {
  stat: async (path: string) => {
    const info = await stat(path);
    return { isFile: info.isFile(), isDirectory: info.isDirectory(), size: info.size };
  },
  read: (path: string): Promise<Uint8Array> => readFile(path),
  write: (path: string, data: Uint8Array) => writeSafely(path, data),
  /** Those of the names that the folder has. One at a time, so that other calls keep their threads. */
  existing: async (folder: string, names: string[]) => {
    const found: string[] = [];
    for (const name of names) {
      const there = await stat(join(folder, name)).then(
        () => true,
        () => false,
      );
      if (there) found.push(name);
    }
    return found;
  },
};

export type FileOps = typeof OPS;

export interface FileRequest {
  id: number;
  op: keyof FileOps;
  args: unknown[];
}

/** An error crosses as its code and message: a copied error loses the code. */
export type FileReply = { id: number; value: unknown } | { id: number; error: { code?: string; message: string } };

export async function answer({ id, op, args }: FileRequest): Promise<FileReply> {
  try {
    return { id, value: await (OPS[op] as (...given: unknown[]) => Promise<unknown>)(...args) };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    return { id, error: { code, message } };
  }
}
