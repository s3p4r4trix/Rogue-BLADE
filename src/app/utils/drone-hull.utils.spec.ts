import { describe, expect, it } from 'vitest';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { computeMaxHullHp, resolveHullHp } from './drone-hull.utils';

describe('drone-hull.utils', () => {
  /** WHY: the Hauler engine housing adds to the hull (core_mechanics.md Section 1); both stat code and clamping must agree. */
  it('should add the engine hull bonus to the hull maximum', () => {
    const hull = HARDWARE_INVENTORY.hulls[0];
    const hauler = HARDWARE_INVENTORY.engines.find((engine) => engine.id === 'eng-hauler')!;
    expect(computeMaxHullHp(hull, null)).toBe(hull.maxHp);
    expect(computeMaxHullHp(hull, hauler)).toBe(hull.maxHp + 60);
    expect(computeMaxHullHp(null, null)).toBe(0);
  });

  /** WHY: pre-rework saves have no hp (full hull) and hand-edited saves can hold junk; neither may reach combat. */
  it('should treat missing or corrupt HP as full and clamp the rest', () => {
    expect(resolveHullHp({}, 80)).toBe(80);
    expect(resolveHullHp({ hp: Number.NaN }, 80)).toBe(80);
    expect(resolveHullHp({ hp: 33.7 }, 80)).toBe(33.7);
    expect(resolveHullHp({ hp: 500 }, 80)).toBe(80);
    expect(resolveHullHp({ hp: -4 }, 80)).toBe(0);
  });
});
