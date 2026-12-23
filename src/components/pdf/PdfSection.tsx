import type { ReactNode } from 'react';
import SidebarSectionHeader from '../SidebarSectionHeader';

/** One block of the left column of the PDF dialog. */
export default function PdfSection({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <SidebarSectionHeader title={title} actions={actions} />
      {children}
    </section>
  );
}
