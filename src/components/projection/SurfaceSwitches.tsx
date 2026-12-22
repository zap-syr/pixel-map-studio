import { getElementState } from '../../lib/patternElements';
import type { SurfaceConfig, SurfaceElementKey } from '../../types/surface';
import Switch from '../ui/Switch';
import Tooltip from '../ui/Tooltip';

export interface SurfaceSwitch {
  key: SurfaceElementKey;
  label: string;
  hint?: string;
}

interface SurfaceSwitchesProps {
  /** The surfaces being edited; a switch is half-way when they differ, and a click turns it on for all. */
  targets: readonly SurfaceConfig[];
  switches: ReadonlyArray<SurfaceSwitch>;
  update: (patch: Partial<SurfaceConfig>) => void;
}

/** Two columns of element switches. */
export default function SurfaceSwitches({ targets, switches, update }: SurfaceSwitchesProps) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
      {switches.map(({ key, label, hint }) => {
        const state = getElementState(targets, key);
        return (
          <Tooltip key={key} content={hint ?? ''} passThrough className="min-w-0">
            <Switch
              checked={state === 'on'}
              mixed={state === 'mixed'}
              onChange={(on) => update({ [key]: on })}
              className="min-h-control"
            >
              {label}
            </Switch>
          </Tooltip>
        );
      })}
    </div>
  );
}
