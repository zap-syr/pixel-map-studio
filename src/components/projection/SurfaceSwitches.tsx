import type { SurfaceConfig, SurfaceElementKey } from '../../types/surface';
import Switch from '../ui/Switch';
import Tooltip from '../ui/Tooltip';

export interface SurfaceSwitch {
  key: SurfaceElementKey;
  label: string;
  hint?: string;
}

interface SurfaceSwitchesProps {
  surface: SurfaceConfig;
  switches: ReadonlyArray<SurfaceSwitch>;
  update: (patch: Partial<SurfaceConfig>) => void;
}

/** Two columns of element switches of a surface. */
export default function SurfaceSwitches({ surface, switches, update }: SurfaceSwitchesProps) {
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
      {switches.map(({ key, label, hint }) => (
        <Tooltip key={key} content={hint ?? ''} passThrough className="min-w-0">
          <Switch checked={surface[key]} onChange={(on) => update({ [key]: on })} className="min-h-control">
            {label}
          </Switch>
        </Tooltip>
      ))}
    </div>
  );
}
