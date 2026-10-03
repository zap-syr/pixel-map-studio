import { getPhysicalSizeM, getTotalResolution } from '../lib/calc';
import { countActivePanels } from '../lib/panels';
import type { PatternConfig } from '../types/pattern';

export default function SummaryInfo({ pattern }: { pattern: PatternConfig }) {
  const res = getTotalResolution(pattern);
  const size = getPhysicalSizeM(pattern);

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-gray-800 bg-gray-900 p-3 text-sm">
      <dt className="text-gray-400">Total resolution</dt>
      <dd className="text-right font-medium text-gray-100">
        {res.width} x {res.height} px
      </dd>
      <dt className="text-gray-400">Physical size</dt>
      <dd className="text-right font-medium text-gray-100">
        {+size.width.toFixed(3)} x {+size.height.toFixed(3)} m
      </dd>
      {pattern.removedPanels.length > 0 && (
        <>
          <dt className="text-gray-400">Active panels</dt>
          <dd className="text-right font-medium text-gray-100">
            {countActivePanels(pattern)} of {pattern.cols * pattern.rows}
          </dd>
        </>
      )}
    </dl>
  );
}
