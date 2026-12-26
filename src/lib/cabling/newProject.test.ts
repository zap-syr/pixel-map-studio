import { describe, expect, it } from 'vitest';
import { createNewProject } from '../newProject';
import { createProjectFile, getProjectFileVersion, parseProjectValue } from '../projectFile';
import { getDeviceGroups } from './controllers';
import { createCablingSetup, createScreenCabling, createSupplySetup } from './defaults';
import { createNewCabling, factoryCablingDefaults, holdsNoCabling } from './newProject';

const device = getDeviceGroups()[0]!.devices[0]!;
const own = {
  family: getDeviceGroups()[0]!.family.id,
  device: device.id,
  backup: true,
  supply: createSupplySetup({ voltage: 120, phases: 1 }),
};
const start = createNewCabling(own);

describe('the cabling of a new project', () => {
  it('is that of the app while the settings are untouched', () => {
    expect(createNewCabling(factoryCablingDefaults())).toEqual(createCablingSetup());
  });

  it('takes controller, backup and supply from the settings, as copies', () => {
    expect(start.controller).toMatchObject({ family: own.family, device: own.device, backup: true });
    expect(start.supply).toEqual(own.supply);
    expect(start.supply).not.toBe(own.supply);
    expect(start.screens).toEqual({});
  });

  it('is something to keep, unlike what the app comes with', () => {
    expect(holdsNoCabling(createCablingSetup())).toBe(true);
    expect(holdsNoCabling(start)).toBe(false);
    const screens = { a: createScreenCabling() };
    expect(holdsNoCabling({ ...createCablingSetup(), screens })).toBe(true);
    const chosen = { a: createScreenCabling({ useMakerFigure: true }) };
    expect(holdsNoCabling({ ...createCablingSetup(), screens: chosen })).toBe(false);
  });

  it('needs the newer file version, so that no older app drops it, and survives the file', () => {
    const file = createProjectFile(createNewProject({}, {}, start));
    expect(file.version).toBe(2);
    expect(getProjectFileVersion(createNewProject())).toBe(1);
    const read = parseProjectValue(JSON.parse(JSON.stringify(file)));
    expect(read.ok && read.project.cabling).toEqual(start);
  });

  it('is never what a file without cabling gets', () => {
    const { cabling: _, ...file } = createProjectFile(createNewProject());
    const read = parseProjectValue(JSON.parse(JSON.stringify(file)));
    expect(read.ok && read.project.cabling).toEqual(createCablingSetup());
  });
});
