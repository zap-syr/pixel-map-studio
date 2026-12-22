import { getPhysicalSizeM, getTotalResolution } from '../lib/calc';
import { countActivePanels } from '../lib/panels';
import type { PatternConfig } from '../types/pattern';

/** Compact summary in the sidebar footer: total resolution, physical size and active panels (tabular numbers). */
export default function SummaryInfo({ pattern }: { pattern: PatternConfig }) {
  const res = getTotalResolution(pattern);
  const size = getPhysicalSizeM(pattern);

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-caption">
      <dt className="text-fg-muted">Total resolution</dt>
      <dd className="text-right font-medium text-fg">
        {res.width} x {res.height} px
      </dd>
      <dt className="text-fg-muted">Physical size</dt>
      <dd className="text-right text-fg">
        {+size.width.toFixed(3)} x {+size.height.toFixed(3)} m
      </dd>
      <dt className="text-fg-muted">Active panels</dt>
      <dd className="text-right text-fg">
        {countActivePanels(pattern)} / {pattern.cols * pattern.rows}
      </dd>
    </dl>
  );
}
