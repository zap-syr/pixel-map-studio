/** Loading several picked files into a limited number of picture slots (pure). */

export interface FilledSlots<T> {
  loaded: T[];
  /** The first file that could not be loaded; null when all of them could. */
  failure: unknown;
  /** Files that were not tried because the slots were full. */
  left: number;
}

/** Loads the files one by one until the slots are full. A file that fails takes no slot. */
export async function fillSlots<F, T>(
  files: readonly F[],
  free: number,
  load: (file: F) => Promise<T>,
): Promise<FilledSlots<T>> {
  const loaded: T[] = [];
  let failure: unknown = null;
  let tried = 0;
  while (tried < files.length && loaded.length < free) {
    try {
      loaded.push(await load(files[tried++]!));
    } catch (error) {
      failure ??= error;
    }
  }
  return { loaded, failure, left: files.length - tried };
}

/** What to tell after filling slots; null when every file was added. `holder` is what holds the slots. */
export function describeFilledSlots(
  { failure, left }: Pick<FilledSlots<unknown>, 'failure' | 'left'>,
  holder: string,
  max: number,
): string | null {
  const failed = failure === null ? '' : failure instanceof Error ? failure.message : 'The image could not be loaded.';
  if (left === 0) return failed || null;
  const skipped = `${left} ${left === 1 ? 'picture was' : 'pictures were'} not added: the ${holder} holds ${max}.`;
  return failed ? `${failed} ${skipped}` : skipped;
}
