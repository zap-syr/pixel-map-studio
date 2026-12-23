import { useEffect, useRef, useState } from 'react';

/**
 * The message of a failed upload. It disappears with the next change of the export settings (`revision`) and
 * is scrolled into view once, when it appears.
 */
export function useUploadError(revision: unknown) {
  // A new object per attempt: the same message twice in a row is still a new error
  const [error, setError] = useState<{ message: string } | null>(null);
  const [seen, setSeen] = useState(revision);
  if (seen !== revision) {
    setSeen(revision);
    setError(null);
  }
  // Once per message: the user may scroll away while it is shown
  const alertRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (error !== null) alertRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const fail = (reason: unknown) =>
    setError({ message: reason instanceof Error ? reason.message : 'The image could not be loaded.' });
  return { message: error?.message ?? null, alertRef, fail, clear: () => setError(null) };
}
