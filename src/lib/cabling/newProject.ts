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

/**
 * No screen holds anything of its own, and controller and supply are those the app comes with or those of `start`,
 * what a new project gets now. Such cabling is nothing that could be lost or that stands in the way of another one.
 */
export function holdsNoCabling(setup: CablingSetup, start?: CablingSetup): boolean {
  const shared = ({ controller, supply }: CablingSetup) => stableJson({ controller, supply });
  const own = shared(setup);
  if (own !== shared(createCablingSetup()) && !(start && own === shared(start))) return false;
  const untouched = stableJson(createScreenCabling());
  return Object.values(setup.screens).every((screen) => stableJson(screen) === untouched);
}
