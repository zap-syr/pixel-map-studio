// Only 2 to 99 counts as a copy index: a larger number is part of the name ("Backup COPY 2019")
const COPY_SUFFIX = /(^| )COPY( ([2-9]|[1-9]\d))?$/;

/**
 * Name for a duplicate of a screen or canvas: "NAME COPY", then "NAME COPY 2", "NAME COPY 3". A suffix the
 * source already has is replaced, not repeated, and the first name that is not taken wins.
 */
export function nextCopyName(sourceName: string, takenNames: readonly string[]): string {
  // A name that is just "COPY" has no base to keep, so only a suffix after a space is stripped
  const base = sourceName.replace(COPY_SUFFIX, (match, lead: string) => (lead === ' ' ? '' : match));
  const taken = new Set(takenNames);
  const prefix = base ? `${base} COPY` : 'COPY';
  let name = prefix;
  for (let n = 2; taken.has(name); n++) name = `${prefix} ${n}`;
  return name;
}
