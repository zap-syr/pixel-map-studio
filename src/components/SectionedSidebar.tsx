import { Fragment, type ReactNode, type Ref, type UIEvent } from 'react';

/** Full-bleed divider (up to the scrollbar gutter) centered in the gap between two sections. */
function SectionDivider() {
  return <div aria-hidden className="-mr-[calc(var(--space-pad)-var(--scrollbar-w))] -ml-pad h-px shrink-0 bg-line" />;
}

interface SectionedSidebarProps {
  /** Sections from top to bottom (the list first), with a divider between them. */
  sections: ReadonlyArray<{ key: string; node: ReactNode }>;
  /** The export footer that stays in view. */
  footer: ReactNode;
  scrollRef?: Ref<HTMLDivElement>;
  onScroll?: (e: UIEvent<HTMLDivElement>) => void;
}

/**
 * Column of the Screens and Surfaces sidebars: scrolling sections over a pinned footer. Shared, so the list and
 * the export button are at identical positions in both.
 */
export default function SectionedSidebar({ sections, footer, scrollRef, onScroll }: SectionedSidebarProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} onScroll={onScroll} className="scroll-stable min-h-0 flex-1">
        <div className="pr-pad-gutter flex flex-col gap-[calc(var(--space-section)/2)] py-pad pl-pad">
          {sections.map(({ key, node }, i) => (
            <Fragment key={key}>
              {i > 0 && <SectionDivider />}
              {node}
            </Fragment>
          ))}
        </div>
      </div>
      {footer}
    </div>
  );
}
