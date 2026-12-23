import type { Ref } from 'react';

/** Floats under its `relative` parent, over what follows, so nothing moves, and lets clicks through. */
export default function UploadErrorMessage({ message, ref }: { message: string; ref: Ref<HTMLParagraphElement> }) {
  return (
    <p
      role="alert"
      ref={ref}
      className="pointer-events-none absolute inset-x-0 top-full z-10 mt-1 rounded-control-sm border border-danger/40 bg-(--danger-bg) px-2 py-1 text-caption text-danger shadow-popover"
    >
      {message}
    </p>
  );
}
