import { useSidebarScroll } from '../../hooks/useSidebarScroll';
import { formatCount } from '../../lib/names';
import { usePanelPresets } from '../../store/panelPresetStore';
import { useCablingUi } from '../../store/useCablingUi';
import { usePatterns } from '../../store/usePatterns';
import { viewStore } from '../../store/viewStore';
import ExportFooter from '../ExportFooter';
import SectionedSidebar from '../SectionedSidebar';
import CablingScreenList from './CablingScreenList';
import CircuitsSection from './CircuitsSection';
import ControllerSection from './ControllerSection';
import { getScreenView } from './getScreenView';
import PanelPowerSection from './PanelPowerSection';
import PortsSection from './PortsSection';
import RoutingSection from './RoutingSection';
import SupplySection from './SupplySection';
import { useCablingViewProps } from './useCablingViewProps';

const NOT_BUILT = 'Export of the cabling plans is not available yet';

const managePresets = () => viewStore.setSettingsOpen(true, 'cabling');

/** The list of screens, then the sections of Data or of Power, over the export button. */
export default function CablingSidebar() {
  const view = useCablingViewProps();
  const presets = usePanelPresets();
  const { selectPattern: onSelectScreen } = usePatterns();
  const { getScroll, setScroll } = useCablingUi();
  const scroll = useSidebarScroll(getScroll, setScroll);
  const props = { ...view, presets, onSelectScreen };
  const { ui } = props;
  const { screen } = getScreenView(props);
  const checked = ui.checked.filter((id) => props.patterns.some((p) => p.id === id)).length;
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
          label={
            checked > 0
              ? `Export ${formatCount(checked, 'screen')} ${ui.mode}`
              : `Export ${screen.screenName || 'Untitled'} ${ui.mode}`
          }
          // The export of the plans is a later package
          disabled
          disabledReason={NOT_BUILT}
          loading={false}
          error={null}
          onExport={() => {}}
          onDismissError={() => {}}
        />
      }
    />
  );
}
