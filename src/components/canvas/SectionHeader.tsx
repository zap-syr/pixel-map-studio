import type { ReactNode } from 'react';

interface SectionHeaderProps {
  title: string;
  /** Count pill next to the title. */
  count?: number;
  /** Actions on the right. */
  children?: ReactNode;
}

/** Title row of a sidebar section: 14 px semibold title, count pill, optional actions. */
export default function SectionHeader({ title, count, children }: SectionHeaderProps) {
  return (
    <div className="flex min-h-control items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-title font-semibold text-fg">{title}</h2>
        {count !== undefined && (
          <span className="inline-flex h-[18px] min-w-5 items-center justify-center rounded-full bg-raised px-1.5 text-caption text-fg-muted tabular">
            {count}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}
