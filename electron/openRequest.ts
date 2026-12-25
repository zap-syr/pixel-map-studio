/** The project file the system asks the app to open (pure). */
import { resolve } from 'node:path';
import { isProjectFile } from './documents.ts';

/**
 * The first project file among the arguments of a start, as a full path, or null. The first argument is the
 * program; switches, also those Chromium adds on its own, and everything else are passed over.
 */
export function projectFromArgv(argv: unknown, workingDirectory: string): string | null {
  if (!Array.isArray(argv)) return null;
  const file = argv.slice(1).find((arg): arg is string => typeof arg === 'string' && !arg.startsWith('-') && isProjectFile(arg));
  return file === undefined ? null : resolve(workingDirectory, file);
}
