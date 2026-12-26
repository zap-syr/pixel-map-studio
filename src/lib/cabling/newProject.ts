// The cabling a new project starts with, and whether anything was done to the cabling of a project since. The
// settings give the start: it is used for new projects only, never for what is read from a file. Pure.
import type { CablingDefaults, CablingSetup } from '../../types/cabling';
import { stableJson } from '../projectChanges';
import { setControllerModel } from './controllers';
import { createCablingSetup, createControllerSetup, createScreenCabling, createSupplySetup } from './defaults';

export const factoryCablingDefaults = (): CablingDefaults => ({
  family: null,
  device: null,
  backup: false,
  supply: createSupplySetup(),
});

export function createNewCabling({ family, device, backup, supply }: CablingDefaults): CablingSetup {
  return {
    ...createCablingSetup(),
    controller: setControllerModel(createControllerSetup({ backup }), family, device),
    supply: { ...supply },
  };
}

/** No screen holds anything of its own, also in the entry it keeps after all was taken back. */
export function holdsNoPlans({ screens }: CablingSetup): boolean {
  const untouched = stableJson(createScreenCabling());
  return Object.values(screens).every((screen) => stableJson(screen) === untouched);
}

/** Controller and supply, which all screens share, are the same in both. */
export function sameShared(a: CablingSetup, b: CablingSetup): boolean {
  const shared = ({ controller, supply }: CablingSetup) => stableJson({ controller, supply });
  return shared(a) === shared(b);
}

/**
 * All is as the app comes, so nothing could be lost. The defaults of the settings are values like any others: a
 * file that holds them needs the version of an app that knows cabling.
 */
export function holdsNoCabling(setup: CablingSetup): boolean {
  return sameShared(setup, createCablingSetup()) && holdsNoPlans(setup);
}
