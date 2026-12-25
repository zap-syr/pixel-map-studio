import { useState } from 'react';
import { factoryScreenDefaults, sameScreenValues, takenFrom, withoutLogo, type ScreenDefaults } from '../../lib/appSettings';
import { DEFAULT_LOGO_CHARS, DEFAULT_LOGO_SIDE, scaleDownImage } from '../../lib/imageFile';
import { ELEMENT_LABELS } from '../../lib/patternElements';
import { appSettings, useAppSettings } from '../../store/appSettingsStore';
import { usePatterns } from '../../store/usePatterns';
import { PATTERN_ELEMENT_KEYS } from '../../types/pattern';
import LogoControl from '../LogoControl';
import PanelFields from '../PanelFields';
import Button from '../ui/Button';
import { labelClass } from '../ui/styles';
import Switch from '../ui/Switch';
import Tooltip from '../ui/Tooltip';
import ScreenPreview from './ScreenPreview';
import SectionFrame from './SectionFrame';

const change = (screen: Partial<ScreenDefaults>) => appSettings.update({ screen });

const shrinkLogo = (dataUrl: string) => scaleDownImage(dataUrl, DEFAULT_LOGO_SIDE, DEFAULT_LOGO_CHARS);

export default function NewScreensSection() {
  const { screen, logoUnsaved } = useAppSettings();
  const { activePattern } = usePatterns();
  // The fields are made anew when all values are replaced: a "Custom" chosen before must not stay
  const [version, setVersion] = useState(0);
  const replace = (next: Partial<ScreenDefaults>) => {
    change(next);
    setVersion((v) => v + 1);
  };

  const takeLabel = `Take from ${activePattern.screenName || 'screen'}`;

  // The logo of the screen stays as it is, the default one made from it is scaled down like an upload
  const takeFromScreen = () => {
    const taken = takenFrom(activePattern);
    replace(taken);
    const logo = taken.customLogoUrl;
    if (!logo) return;
    void shrinkLogo(logo).then(
      (small) => {
        if (small !== logo && appSettings.getState().screen.customLogoUrl === logo) change({ customLogoUrl: small });
      },
      // A picture that cannot be decoded here is kept as the screen has it
      () => {},
    );
  };

  const reset = () => {
    const before = screen;
    replace(withoutLogo(factoryScreenDefaults()));
    return () => replace(withoutLogo(before));
  };

  return (
    <SectionFrame
      title="New screens"
      values={screen}
      isDefault={sameScreenValues(factoryScreenDefaults(), screen)}
      onReset={reset}
      message="New screens is back to the defaults. The logo is kept."
    >
      <div className="-mt-1.5 flex h-7 items-center justify-between gap-4">
        <p className="min-w-0 truncate text-caption text-fg-muted">
          For Add screen and New project. Screens you already have do not change.
        </p>
        <Tooltip content={takeLabel} onlyWhenTruncated className="shrink-0">
          <Button size="sm" className="w-35" onClick={takeFromScreen}>
            <span className="block max-w-30 truncate">{takeLabel}</span>
          </Button>
        </Tooltip>
      </div>

      <div className="mt-2.5 flex gap-7.5">
        <div className="flex w-75 shrink-0 flex-col gap-2.5">
          <PanelFields key={version} value={screen} onChange={change} />
        </div>
        <div className="flex w-75 shrink-0 flex-col">
          <span className={labelClass}>Pattern elements</span>
          <ScreenPreview screen={screen} />
          <div className="grid h-28 grid-cols-2 gap-x-2">
            {PATTERN_ELEMENT_KEYS.map((key) => (
              <Switch key={key} checked={screen[key]} onChange={(on) => change({ [key]: on })} className="h-7">
                {ELEMENT_LABELS[key]}
              </Switch>
            ))}
          </div>
          <div className="mt-1">
            <LogoControl
              targets={[screen]}
              onChange={change}
              prepare={shrinkLogo}
              note={logoUnsaved ? 'Too large to keep: lasts until the app closes.' : undefined}
            />
          </div>
        </div>
      </div>
    </SectionFrame>
  );
}
