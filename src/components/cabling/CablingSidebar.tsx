import { formatCount } from '../../lib/names';
import ExportFooter from '../ExportFooter';
import SectionedSidebar from '../SectionedSidebar';
import CablingScreenList from './CablingScreenList';
import CircuitsSection from './CircuitsSection';
import ControllerSection from './ControllerSection';
import { getScreenView } from './getScreenView';
import PanelPowerSection, { type PanelPowerSectionProps } from './PanelPowerSection';
import PortsSection from './PortsSection';
import RoutingSection from './RoutingSection';
import SupplySection from './SupplySection';

export interface CablingSidebarProps extends PanelPowerSectionProps {
  onSelectScreen: (id: string) => void;
}

/** The list of screens, then the sections of Data or of Power, over the export button. */
export default function CablingSidebar(props: CablingSidebarProps) {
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
          { key: 'panel', node: <PanelPowerSection {...props} /> },
          { key: 'supply', node: <SupplySection {...props} /> },
          { key: 'routing', node: <RoutingSection {...props} /> },
          { key: 'circuits', node: <CircuitsSection {...props} /> },
        ];
  return (
    <SectionedSidebar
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
          loading={false}
          error={null}
          onExport={() => {}}
          onDismissError={() => {}}
        />
      }
    />
  );
}
