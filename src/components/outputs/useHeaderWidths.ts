import { useLayoutEffect, useState } from 'react';
import type { HeaderWidths } from '../../lib/outputMap/header';

/** A name no longer than this is never cut, and a longer one keeps its width: the numbers go up to it. */
const SHORT_NAME = 'OUT 32';

let ruler: HTMLSpanElement | null = null;

/** Width of a text as a frame header draws it, in whole px. */
function measure(text: string, weight = ''): number {
  if (!ruler) {
    ruler = document.createElement('span');
    ruler.setAttribute('aria-hidden', 'true');
    document.body.append(ruler);
  }
  ruler.className = `pointer-events-none invisible fixed top-0 left-0 text-caption whitespace-nowrap tabular ${weight}`;
  ruler.textContent = text;
  const { width } = ruler.getBoundingClientRect();
  ruler.textContent = '';
  return Math.ceil(width);
}

/** The measured widths of a header's texts; null only before the first layout. */
export function useHeaderWidths(name: string, size: string, sizeAndRate: string, flag: string): HeaderWidths | null {
  const [widths, setWidths] = useState<HeaderWidths | null>(null);
  useLayoutEffect(() => {
    const read = () =>
      setWidths({
        name: measure(name, 'font-semibold'),
        shortName: measure(SHORT_NAME, 'font-semibold'),
        size: measure(size),
        sizeAndRate: measure(sizeAndRate),
        flag: flag ? measure(flag) : 0,
      });
    read();
    // The web font may arrive after the first measurement
    document.fonts.addEventListener('loadingdone', read);
    return () => document.fonts.removeEventListener('loadingdone', read);
  }, [name, size, sizeAndRate, flag]);
  return widths;
}
