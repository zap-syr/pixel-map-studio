import { useRef } from 'react';
import { describeEditedScreen } from '../lib/screenLabels';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import PanelFields from './PanelFields';
import SidebarSectionHeader from './SidebarSectionHeader';
import ThemeSwatch from './ThemeSwatch';
import Button from './ui/Button';
import Tooltip from './ui/Tooltip';

const BODY_ID = 'screen-settings-body';

export default function PatternForm() {
  const { activePattern: p, updatePattern, screenGroups } = usePatterns();
  const { collapsed, toggleSection } = useScreensUi();
  const { selectedIds } = useScreenSelection();
  const selectedCount = selectedIds.length;
  // The edited screen can sit in a collapsed group, out of sight in the list: say where it is
  const hiddenInGroup = screenGroups.find((g) => g.collapsed && g.screenIds.includes(p.id))?.name ?? null;
  const editedNote = describeEditedScreen({ name: p.screenName, selectedCount, hiddenInGroup });

  // Typing or stepping through a smaller grid must not lose removed panels: while Columns or Rows has the focus,
  // every change sends the set from the moment of focus, and the reducer prunes that original set
  const removedAtFocus = useRef<string[] | null>(null);
  const gridEdit = {
    onFocus: () => {
      removedAtFocus.current = p.removedPanels;
    },
    onBlur: () => {
      removedAtFocus.current = null;
    },
  };
  const changeGrid = (patch: { cols?: number; rows?: number }) => {
    const removedPanels = removedAtFocus.current;
    updatePattern(p.id, removedPanels ? { ...patch, removedPanels } : patch);
  };

  const open = !collapsed.settings;

  return (
    <section aria-label="Screen settings" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Settings"
        note={
          <Tooltip content={editedNote.text} side="bottom" className="min-w-0" passThrough>
            <span className={`inline-flex min-w-0 items-center gap-1.5 text-fg ${hiddenInGroup ? 'max-w-64' : selectedCount >= 2 ? 'max-w-56' : 'max-w-40'}`}>
              <ThemeSwatch theme={p.colorTheme} />
              {/* One text run, so the comma sits right after the name (no flex gap before it) */}
              <span className="min-w-0 truncate">
                {editedNote.prefix && <span className="text-fg-muted">{editedNote.prefix}</span>}
                {editedNote.name}
                {editedNote.suffix && <span className="text-fg-muted">{editedNote.suffix}</span>}
              </span>
            </span>
          </Tooltip>
        }
        collapse={{ collapsed: collapsed.settings, onToggle: () => toggleSection('settings'), bodyId: BODY_ID }}
      />

      {open && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <PanelFields value={p} onChange={(patch) => updatePattern(p.id, patch)} onGridChange={changeGrid} gridEdit={gridEdit} />

          {p.removedPanels.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-control border border-line bg-field py-1.5 pr-1.5 pl-3">
              <div className="min-w-0">
                <p className="text-body text-fg tabular">
                  {p.removedPanels.length} {p.removedPanels.length === 1 ? 'panel' : 'panels'} removed
                </p>
                <p className="text-caption text-fg-subtle">They are transparent in the exported PNG.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => updatePattern(p.id, { removedPanels: [] })}>
                Restore all
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
