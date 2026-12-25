/**
 * Ids "{seed}-1", "{seed}-2", ... for a reducer that needs an unknown number of new ids: with a random seed in the
 * action they are unique, and the reducer gives the same result when it runs twice.
 */
export function sequentialIds(seed: string): () => string {
  let n = 0;
  return () => `${seed}-${++n}`;
}

/**
 * A random id in the form of a UUID (version 4). Not `crypto.randomUUID`: that exists in a secure context only, so
 * the app would not start over plain http from another computer.
 */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
