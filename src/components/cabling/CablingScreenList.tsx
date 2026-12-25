import { useEffect, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { getDataStatus, getPowerStatus, type ScreenStatus } from '../../lib/cabling/view';
import { revealInList } from '../../lib/listScroll';
import ListSection from '../ListSection';
import ThemeSwatch from '../ThemeSwatch';
import Checkbox from '../ui/Checkbox';
import ListRow from '../ui/ListRow';
import type { MenuEntry } from '../ui/Menu';
import { getScreenView } from './getScreenView';
import type { CablingViewProps } from './types';

const TONE = { plain: '', warn: 'text-warning', error: 'text-danger' } as const;

function Status({ text, tone }: ScreenStatus) {
  return (
    <span className={`inline-flex items-center gap-1 ${TONE[tone]}`}>
      {tone === 'error' && <TriangleAlert size={14} role="img" aria-label="Errors" />}
      {text}
    </span>
  );
}

interface CablingScreenListProps extends CablingViewProps {
  onSelectScreen: (id: string) => void;
}

/** The screens of the project with where their cabling stands. Screens are added and removed in Screens. */
export default function CablingScreenList(props: CablingScreenListProps) {
  const { patterns, cabling, dispatch, ui, onUiChange, onSelectScreen } = props;
  const { screen, data, power } = getScreenView(props);
  const isData = ui.mode === 'data';
  const checked = patterns.filter((p) => ui.checked.includes(p.id)).map((p) => p.id);
  const setChecked = (next: string[]) => onUiChange((current) => ({ ...current, checked: next }));

  // The screen on show is in sight, also when it was chosen in another view or by an undo
  const listRef = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    const list = listRef.current;
    if (list) revealInList(list, list.querySelector(`[data-screen-id="${screen.id}"]`));
  }, [screen.id]);

  return (
    <ListSection
      title="Screens"
      count={patterns.length}
      actions={null}
      selectAll={{
        checked: checked.length === patterns.length,
        indeterminate: checked.length > 0 && checked.length < patterns.length,
        onChange: () => setChecked(checked.length === patterns.length ? [] : patterns.map((p) => p.id)),
        label: 'Select all screens',
      }}
      listProps={{ ref: listRef, 'aria-label': 'Screens' }}
    >
      {patterns.map((pattern, i) => {
        const name = pattern.screenName || 'Untitled';
        const own = cabling.screens[pattern.id];
        const status = isData
          ? getDataStatus(data.result.screens[i]!, data.result.problem, data.screens[i]!.errors)
          : getPowerStatus(power.project.screens[i]!, power.screens[i]!.errors);
        const menu: MenuEntry[] = [
          {
            type: 'item',
            id: 'auto',
            label: 'Auto route',
            // A hand-made plan is replaced from its section, which asks first
            disabled: !!own?.[ui.mode]?.edited,
            onSelect: () => dispatch({ type: 'cabling/autoRoute', mode: ui.mode, id: pattern.id }),
          },
          {
            type: 'item',
            id: 'clear',
            label: `Clear ${ui.mode} routing`,
            danger: true,
            disabled: !own?.[ui.mode],
            onSelect: () => dispatch({ type: 'cabling/clear', mode: ui.mode, id: pattern.id }),
          },
        ];
        return (
          <li key={pattern.id} data-screen-id={pattern.id}>
            <ListRow
              label={name}
              active={pattern.id === screen.id}
              selected={checked.includes(pattern.id)}
              onSelect={() => onSelectScreen(pattern.id)}
              leading={
                <>
                  <Checkbox
                    checked={checked.includes(pattern.id)}
                    onChange={(on) =>
                      setChecked(on ? [...checked, pattern.id] : checked.filter((id) => id !== pattern.id))
                    }
                    aria-label={`Select ${name}`}
                  />
                  <ThemeSwatch theme={pattern.colorTheme} />
                </>
              }
              meta={<Status {...status} />}
              menuItems={menu}
            />
          </li>
        );
      })}
    </ListSection>
  );
}
