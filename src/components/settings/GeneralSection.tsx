import { useId, type ReactNode } from 'react';
import type { ScrollMode } from '../../lib/appSettings';
import { DEFAULT_DENSITY, type Density } from '../../lib/density';
import { appSettings, useAppSettings } from '../../store/appSettingsStore';
import { chooseDensity, useViewState } from '../../store/viewStore';
import SegmentedControl, { type Segment } from '../ui/SegmentedControl';
import { labelClass } from '../ui/styles';
import Switch from '../ui/Switch';
import { isMacPlatform } from '../ui/textHelpers';
import SectionFrame from './SectionFrame';

const DENSITY_CHOICES: ReadonlyArray<Segment<Density>> = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
];

const SCROLL_CHOICES: ReadonlyArray<Segment<ScrollMode>> = [
  { value: 'auto', label: 'Auto' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'pan', label: 'Pan' },
];

/** What the chosen mode does. */
const SCROLL_HINTS: Record<ScrollMode, string> = {
  auto: 'Auto: a mouse wheel zooms, two fingers on a touchpad pan.',
  zoom: 'Zoom: a mouse wheel and two fingers on a touchpad zoom.',
  pan: `Pan: a mouse wheel and two fingers pan, ${isMacPlatform() ? 'Cmd' : 'Ctrl'} + wheel zooms.`,
};

/** A label, its control and what it does in a line under it. */
function Group({ label, hint, children }: { label: string; hint: string; children: (labelId: string) => ReactNode }) {
  const labelId = useId();
  return (
    <div className="flex flex-col items-start">
      <span id={labelId} className={labelClass}>
        {label}
      </span>
      <div className="mt-1">{children(labelId)}</div>
      <p className="mt-1.5 text-caption text-fg-subtle">{hint}</p>
    </div>
  );
}

export default function GeneralSection() {
  const { scroll, snapping } = useAppSettings();
  const { density } = useViewState();

  const reset = () => {
    const before = { density, scroll, snapping };
    chooseDensity(DEFAULT_DENSITY);
    appSettings.update({ scroll: 'auto', snapping: true });
    return () => {
      chooseDensity(before.density);
      appSettings.update({ scroll: before.scroll, snapping: before.snapping });
    };
  };

  return (
    <SectionFrame
      title="General"
      values={[density, scroll, snapping]}
      isDefault={density === DEFAULT_DENSITY && scroll === 'auto' && snapping}
      onReset={reset}
      message="General is back to the defaults."
    >
      <div className="flex flex-col gap-5">
        <Group label="Density" hint="The same choice as in the View menu.">
          {(labelId) => (
            <div className="w-65">
              <SegmentedControl aria-labelledby={labelId} fullWidth value={density} options={DENSITY_CHOICES} onChange={chooseDensity} />
            </div>
          )}
        </Group>
        <Group label="Mouse and touchpad scroll" hint={`${SCROLL_HINTS[scroll]} A pinch always zooms.`}>
          {(labelId) => (
            <div className="w-90">
              <SegmentedControl
                aria-labelledby={labelId}
                fullWidth
                value={scroll}
                options={SCROLL_CHOICES}
                onChange={(value) => appSettings.update({ scroll: value })}
              />
            </div>
          )}
        </Group>
        <Group label="Snapping" hint="On Canvas and Outputs. Holding Alt does the opposite.">
          {() => (
            <Switch checked={snapping} onChange={(value) => appSettings.update({ snapping: value })} className="h-control">
              Snap while dragging
            </Switch>
          )}
        </Group>
      </div>
    </SectionFrame>
  );
}
