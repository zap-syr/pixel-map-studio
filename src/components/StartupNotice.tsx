import { useEffect, useState } from 'react';

/** A quick start shows nothing at all. */
const DELAY_MS = 300;

/** What stands in for the app while the pictures of the project are read. */
export default function StartupNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <p role="status" className="flex h-screen items-center justify-center text-body text-fg-muted">
      {shown ? 'Loading pictures...' : ''}
    </p>
  );
}
