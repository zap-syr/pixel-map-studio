/**
 * What `promise` gives within `ms`, else undefined. Only the wait ends, the work goes on: a read of a file on a
 * drive that does not answer cannot be called off.
 */
export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
