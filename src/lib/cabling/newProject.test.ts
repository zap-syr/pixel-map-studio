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

  it('counts as no cabling: the one of the app and the one a new project gets now', () => {
    expect(holdsNoCabling(createCablingSetup())).toBe(true);
    expect(holdsNoCabling(start, start)).toBe(true);
    // Left from other settings, it is something to keep
    expect(holdsNoCabling(start)).toBe(false);
    const screens = { a: createScreenCabling() };
    expect(holdsNoCabling({ ...start, screens }, start)).toBe(true);
    const chosen = { a: createScreenCabling({ useMakerFigure: true }) };
    expect(holdsNoCabling({ ...start, screens: chosen }, start)).toBe(false);
  });

  it('needs no newer file version, and survives the file', () => {
    const data = createNewProject({}, {}, start);
    expect(getProjectFileVersion(data, start)).toBe(1);
    expect(getProjectFileVersion(data)).toBe(2);
    const file = createProjectFile(data, new Date(), start);
    expect(file.version).toBe(1);
    const read = parseProjectValue(JSON.parse(JSON.stringify(file)));
    expect(read.ok && read.project.cabling).toEqual(start);
  });

  it('is never what a file without cabling gets', () => {
    const { cabling: _, ...file } = createProjectFile(createNewProject());
    const read = parseProjectValue(JSON.parse(JSON.stringify(file)));
    expect(read.ok && read.project.cabling).toEqual(createCablingSetup());
  });
});
