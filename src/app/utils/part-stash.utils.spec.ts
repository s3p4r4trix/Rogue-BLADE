import { describe, expect, it } from 'vitest';
import { getPartFabricationCost } from './part-stash.utils';

describe('part-stash.utils', () => {
  /**
   * WHY: core_mechanics.md 6.8.4 examples. Price is 8 Credits and 4 Scrap per (halved) blueprint Zenith Data,
   * so the documented table must hold exactly.
   */
  it.each([
    ['hull-carbon', 48, 24],
    ['blade-hammer', 64, 32],
    ['hull-durasteel', 144, 72],
    ['blade-energy', 360, 180],
    ['hull-tungsten', 240, 120],
    ['hull-neutronium', 400, 200]
  ])('should price %s at %i Credits and %i Scrap', (componentId, credits, scrap) => {
    expect(getPartFabricationCost(componentId)).toEqual({ credits, scrap });
  });

  /** WHY: starter parts are free and unlimited, and unknown ids have no price to charge. */
  it('should not price starter parts or unknown ids', () => {
    expect(getPartFabricationCost('hull-scrap')).toBeNull();
    expect(getPartFabricationCost('nope')).toBeNull();
  });
});
