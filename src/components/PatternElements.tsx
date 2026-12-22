import { countEnabledElements, ELEMENT_LABELS, getBatchTargets, getElementState } from '../lib/patternElements';
import { PATTERN_ELEMENT_KEYS, type PatternConfig, type PatternElementKey } from '../types/pattern';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import LogoControl from './LogoControl';
import SidebarSectionHeader from './SidebarSectionHeader';
import Switch from './ui/Switch';

const BODY_ID = 'pattern-elements-body';

/**
 * Per-screen switches for what a pattern shows. With a multi-selection the switches edit all selected screens
 * (a switch is half-way when they differ; a click turns it on for all).
 */
export default function PatternElements() {
  const { patterns, activePattern, updatePattern } = usePatterns();
  const { selectedIds } = useScreenSelection();
  const { collapsed, toggleSection } = useScreensUi();

  const targets = getBatchTargets(patterns, selectedIds, activePattern);
  const batch = targets.length >= 2;
  const open = !collapsed.elements;
  const logoState = getElementState(targets, 'showLogo');

  const setElement = (key: PatternElementKey, on: boolean) => {
    const patch: Partial<Record<PatternElementKey, boolean>> = {};
    patch[key] = on;
    for (const t of targets) updatePattern(t.id, patch as Partial<PatternConfig>);
  };

  const note = batch
    ? `${targets.length} selected`
    : collapsed.elements
      ? `${countEnabledElements(activePattern)}/${PATTERN_ELEMENT_KEYS.length}`
      : undefined;

  return (
    <section aria-label="Pattern elements" className="flex flex-col gap-field">
      <SidebarSectionHeader
        title="Pattern elements"
        note={note}
        collapse={{ collapsed: collapsed.elements, onToggle: () => toggleSection('elements'), bodyId: BODY_ID }}
      />

      {open && (
        <div id={BODY_ID} className="flex flex-col gap-field">
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            {PATTERN_ELEMENT_KEYS.map((key) => {
              const state = getElementState(targets, key);
              return (
                <Switch
                  key={key}
                  checked={state === 'on'}
                  mixed={state === 'mixed'}
                  onChange={(on) => setElement(key, on)}
                  className="min-h-control"
                >
                  {ELEMENT_LABELS[key]}
                </Switch>
              );
            })}
          </div>
          {/* Keyed by the targets so an upload error does not follow the user to other screens */}
          {logoState !== 'off' && (
            <LogoControl
              key={targets.map((t) => t.id).join(',')}
              targets={targets}
              onChange={(patch) => {
                for (const t of targets) updatePattern(t.id, patch);
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
