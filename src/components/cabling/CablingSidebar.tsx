import { useSidebarScroll } from '../../hooks/useSidebarScroll';
import { downloadCablingPng, getCablingExportPlan } from '../../lib/cabling/exportCabling';
import { RENDERING, reportSaving, savingText } from '../../lib/exportProgress';
import { useUnits } from '../../store/appSettingsStore';
import { cablingExports } from '../../store/cablingExportStore';
import { usePanelPresets } from '../../store/panelPresetStore';
import { useCablingUi } from '../../store/useCablingUi';
import { usePatterns } from '../../store/usePatterns';
import { viewStore } from '../../store/viewStore';
import ExportFooter from '../ExportFooter';
import SectionedSidebar from '../SectionedSidebar';
import CablingScreenList from './CablingScreenList';
import CircuitsSection from './CircuitsSection';
import ControllerSection from './ControllerSection';
import PanelPowerSection from './PanelPowerSection';
import PortsSection from './PortsSection';
import RoutingSection from './RoutingSection';
import SupplySection from './SupplySection';
import { useCablingViewProps } from './useCablingViewProps';

const managePresets = () => viewStore.setSettingsOpen(true, 'cabling');

/** The list of screens, then the sections of Data or of Power, over the export button. */
export default function CablingSidebar() {
  const view = useCablingViewProps();
  const units = useUnits();
  const presets = usePanelPresets();
  const { selectPattern: onSelectScreen } = usePatterns();
  const { getScroll, setScroll } = useCablingUi();
  const scroll = useSidebarScroll(getScroll, setScroll);
  const props = { ...view, presets, onSelectScreen };
  const { ui, patterns, cabling, activeId } = props;
  // The export state outlives this component, so a running export survives a view switch
  const { job, progress, error, label: runningLabel } = cablingExports.useState();
  const { targets, label, reason } = getCablingExportPlan(patterns, cabling, ui.mode, ui.checked, activeId);

  const exportPlans = () => {
    if (targets.length === 0) return;
    const save = (onProgress?: (done: number, total: number) => void) =>
      downloadCablingPng(patterns, cabling, targets, ui.mode, ui.side, units, onProgress);
    if (targets.length === 1) {
      void cablingExports.run(
        'single',
        async (setProgress) => {
          setProgress(RENDERING);
          await save();
        },
        label,
      );
      return;
    }
    void cablingExports.run(
      'batch',
      (setProgress) => {
        setProgress(savingText(1, targets.length));
        return save(reportSaving(setProgress));
      },
      label,
    );
  };

  const sections =
    ui.mode === 'data'
      ? [
          { key: 'controller', node: <ControllerSection {...props} /> },
          { key: 'routing', node: <RoutingSection {...props} /> },
          { key: 'ports', node: <PortsSection {...props} /> },
        ]
      : [
          { key: 'panel', node: <PanelPowerSection {...props} onManagePresets={managePresets} /> },
          { key: 'supply', node: <SupplySection {...props} /> },
          { key: 'routing', node: <RoutingSection {...props} /> },
          { key: 'circuits', node: <CircuitsSection {...props} /> },
        ];
  return (
    <SectionedSidebar
      {...scroll}
      sections={[{ key: 'screens', node: <CablingScreenList {...props} /> }, ...sections]}
      footer={
        <ExportFooter
          label={runningLabel ?? label}
          onExport={exportPlans}
          loading={job !== null}
          disabled={targets.length === 0}
          disabledReason={job === null ? reason : undefined}
          progress={progress}
          error={error}
          onDismissError={cablingExports.dismissError}
        />
      }
    />
  );
}
