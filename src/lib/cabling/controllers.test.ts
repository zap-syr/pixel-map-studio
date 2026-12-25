import { describe, expect, it } from 'vitest';
import type { BitDepth } from '../../types/cabling';
import { getCapacity, getDevice, getFamilyPortPx, getPortSlots } from './controllers';
import { createControllerSetup } from './defaults';

const px = (family: 'novastar-mx' | 'novastar-legacy' | 'brompton', frameRate: number, bitDepth: BitDepth, lowLatency = false) =>
  getFamilyPortPx(family, { frameRate, bitDepth, lowLatency });

describe('pixels of a port', () => {
  it('reproduces the NovaStar COEX table', () => {
    expect([30, 50, 60, 120].map((f) => px('novastar-mx', f, 8))).toEqual([1319444, 791667, 659722, 329861]);
    expect([30, 50, 60, 120].map((f) => px('novastar-mx', f, 12))).toEqual([659722, 395833, 329861, 164931]);
    // 10 bit takes the lower figure, the one for cards other than A10s and A8s Pro
    expect(px('novastar-mx', 60, 10)).toBe(329861);
    expect(px('novastar-mx', 60, 8, true)).toBe(659722);
  });

  it('reproduces the Brompton table and halves it for ultra low latency', () => {
    expect([30, 50, 60, 120, 240].map((f) => px('brompton', f, 8))).toEqual([1050000, 630000, 525000, 262500, 131250]);
    expect([30, 50, 60, 120, 240].map((f) => px('brompton', f, 10))).toEqual([840000, 504000, 420000, 210000, 105000]);
    expect([30, 50, 60, 120, 240].map((f) => px('brompton', f, 12))).toEqual([700000, 420000, 350000, 175000, 87500]);
    expect(px('brompton', 60, 8, true)).toBe(262500);
  });

  it('knows the older NovaStar figures and none for custom', () => {
    expect(px('novastar-legacy', 60, 8)).toBe(650000);
    expect(px('novastar-legacy', 60, 10)).toBe(320000);
    expect(getFamilyPortPx('custom', { frameRate: 60, bitDepth: 8, lowLatency: false })).toBeNull();
  });
});

describe('getCapacity', () => {
  it('needs a controller, a limit and a port', () => {
    expect(getCapacity(createControllerSetup()).problem).toBe('no-controller');
    expect(getCapacity(createControllerSetup({ family: 'custom' })).problem).toBe('no-port-limit');
    expect(getCapacity(createControllerSetup({ family: 'brompton', device: 't1', backup: true })).problem).toBe('no-ports');
  });

  it('pairs the ports of the MX40 Pro, B11 behind P1', () => {
    const { capacity } = getCapacity(createControllerSetup({ family: 'novastar-mx', backup: true }));
    expect(getDevice({ family: 'novastar-mx', device: null })?.name).toBe('MX40 Pro');
    expect(capacity?.slots).toHaveLength(10);
    expect(capacity?.slots[0]).toEqual({ port: 1, backup: 11 });
    expect(capacity?.slots[9]).toEqual({ port: 10, backup: 20 });
    expect(capacity).toMatchObject({ portPx: 659722, totalPx: 9000000, countsRectangle: false, maxPanels: null });
  });

  it('pairs Brompton ports side by side and limits its panels', () => {
    const { capacity } = getCapacity(createControllerSetup({ family: 'brompton', backup: true }));
    expect(capacity?.slots).toEqual([{ port: 1, backup: 2 }, { port: 3, backup: 4 }, { port: 5, backup: 6 }, { port: 7, backup: 8 }]);
    expect(capacity?.maxPanels).toBe(50);
    expect(getCapacity(createControllerSetup({ family: 'brompton' })).capacity?.maxPanels).toBe(500);
    expect(getPortSlots(40, 'trunks', true).map((s) => s.port).slice(9, 11)).toEqual([10, 21]);
  });

  it('takes the own limit of the user and the custom values', () => {
    expect(getCapacity(createControllerSetup({ family: 'novastar-mx', portPx: 500000 })).capacity?.portPx).toBe(500000);
    const custom = createControllerSetup({
      family: 'custom', portPx: 400000, custom: { ports: 4, totalPx: 1000000, countsRectangle: false }, backup: true,
    });
    expect(getCapacity(custom).capacity).toMatchObject({ portPx: 400000, totalPx: 1000000, countsRectangle: false });
    expect(getCapacity(custom).capacity?.slots).toEqual([{ port: 1, backup: 3 }, { port: 2, backup: 4 }]);
  });
});
