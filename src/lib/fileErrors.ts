/** Why a file operation failed, in words, for the codes of Node and the error names of a browser (pure). */
const REASONS: Record<string, string> = {
  ENOSPC: 'there is not enough free space',
  QuotaExceededError: 'there is not enough free space',
  EACCES: 'it is read-only or permission was not given',
  EPERM: 'it is read-only or permission was not given',
  NotAllowedError: 'permission was not given',
  NoModificationAllowedError: 'it is locked or read-only',
  EROFS: 'the drive is read-only',
  EBUSY: 'another program is using it',
  NotFoundError: 'it is no longer there',
  ENOENT: 'it is no longer there',
};

/** The end of a message, before its period: the reason where one is known, else the code itself. */
export function fileReason(code: string | undefined): string {
  if (!code) return '';
  const known = REASONS[code];
  return known ? `: ${known}` : ` (${code})`;
}
