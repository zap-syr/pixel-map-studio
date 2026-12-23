import { DOMAINS, type DomainId } from '../lib/domains';
import { useProject } from '../store/useProject';
import PdfExportButton from './PdfExportButton';
import ProjectMenu from './ProjectMenu';
import ProjectNameField from './ProjectNameField';
import SettingsMenu from './SettingsMenu';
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

/** 44 px application bar: project identity (left), workspace domain (center), project actions (right). */
export default function TopBar({ domain, onDomainChange }: TopBarProps) {
  const { projectName, setProjectName } = useProject();

  return (
    <header className="app-titlebar flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel select-none">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <AppMark />
        <h1 className="shrink-0 text-body font-semibold tracking-tight text-fg">PixelMap Studio</h1>
        <span aria-hidden className="shrink-0 text-body text-fg-disabled">
          /
        </span>
        <ProjectNameField name={projectName} onRename={setProjectName} />
      </div>

      <SegmentedControl
        size="sm"
        value={domain}
        options={DOMAIN_SEGMENTS}
        onChange={onDomainChange}
        aria-label="Workspace domain"
        className="shrink-0"
      />

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        <ProjectMenu />
        <PdfExportButton domain={domain} />
        <SettingsMenu />
      </div>
    </header>
  );
}
