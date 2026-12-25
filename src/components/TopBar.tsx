import { useViewCommands } from '../hooks/useViewCommands';
import { DOMAINS, type DomainId } from '../lib/domains';
import { setPlace, usePlace } from '../store/placeStore';
import { useProject } from '../store/useProject';
import FileMenu from './FileMenu';
import PdfExportButton from './PdfExportButton';
import ProjectNameField from './ProjectNameField';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';

interface TopBarProps {
  domain: DomainId;
  onDomainChange: (domain: DomainId) => void;
}

const DOMAIN_SEGMENTS: ReadonlyArray<Segment<DomainId>> = DOMAINS.map((d) => ({
  value: d.id,
  label: d.label,
  disabled: !d.enabled,
  tooltip: d.enabled ? undefined : d.hint,
  // The visible label stays in the accessible name; the reason is read out with it
  ariaLabel: d.enabled || !d.hint ? undefined : `${d.label}, ${d.hint.toLowerCase()}`,
}));

/** The browser tab icon: drawn on whole pixels at 16 px, the size it has here. */
function AppMark() {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" draggable={false} className="size-4 shrink-0" />;
}

/**
 * 44 px application bar: menu bar (not in the desktop app on macOS) and project name (left), workspace domain
 * (center), PDF export (right). The side columns are equal and carry the insets, so the domain switch stands
 * exactly in the center. Below the minimum width, where the name is at its narrowest, the bar no longer shrinks.
 */
export default function TopBar({ domain, onDomainChange }: TopBarProps) {
  const { projectName, setProjectName, unsaved } = useProject();
  const pdfOpen = usePlace().pdf;
  const setPdfOpen = (pdf: boolean) => setPlace({ pdf });
  useViewCommands();

  return (
    <header className="app-titlebar grid h-11 min-w-[calc(727px+2*var(--space-pad))] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-3 border-b border-line bg-panel select-none">
      <div className="app-titlebar-start flex min-w-0 items-center gap-1.5">
        <AppMark />
        <h1 className="sr-only">ScreenMap Studio</h1>
        <FileMenu onExportPdf={() => setPdfOpen(true)} />
        <span aria-hidden className="app-titlebar-divider h-4 w-px shrink-0 bg-popover" />
        <ProjectNameField name={projectName} unsaved={unsaved} onRename={setProjectName} />
      </div>

      <SegmentedControl
        size="sm"
        value={domain}
        options={DOMAIN_SEGMENTS}
        onChange={onDomainChange}
        aria-label="Workspace domain"
        className="shrink-0"
      />

      <div className="app-titlebar-end flex min-w-0 items-center justify-end">
        <PdfExportButton domain={domain} open={pdfOpen} onOpenChange={setPdfOpen} />
      </div>
    </header>
  );
}
