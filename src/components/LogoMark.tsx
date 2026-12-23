import { Fragment, useId } from 'react';
import { MARK_SLICES, MARK_STOPS, MARK_VIEW_BOX } from '../lib/logoMark';

/** The mark of the app, shown where it is used until an image is uploaded. */
export default function LogoMark({ className }: { className: string }) {
  const id = useId();
  return (
    <svg className={className} viewBox={MARK_VIEW_BOX} aria-hidden>
      {MARK_SLICES.map(({ path, gradient }, i) => (
        <Fragment key={path}>
          <linearGradient id={`${id}-${i}`} gradientUnits="userSpaceOnUse" {...gradient}>
            {MARK_STOPS.map(([offset, color]) => (
              <stop key={offset} offset={offset} stopColor={color} />
            ))}
          </linearGradient>
          <path d={path} fill={`url(#${id}-${i})`} />
        </Fragment>
      ))}
    </svg>
  );
}
