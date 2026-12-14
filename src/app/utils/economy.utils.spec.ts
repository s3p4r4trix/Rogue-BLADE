import { describe, expect, it } from 'vitest';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { DEFAULT_RESEARCH_PROJECT_DEFINITIONS } from '../data/research-projects.data';
import { PlayerResources } from '../models/player-model';
import {
  canAffordCost,
  computeDefeatSalvage,
  computeRepairScrapCost,
  getWinLoot,
  getWinLootRange,
  rollWinLoot,
  computeZenithDataReward,
  getDroneFabricationCost,
  isTotalSquadWipe,
  negateCost,
  sanitizeResources
} from './economy.utils';

const BROKE: PlayerResources = { credits: 0, scrap: 0, polymer: 0, zenithData: 0 };

describe('economy.utils', () => {
  /**
   * WHY: Every purchase gate (research, fabrication, Hub "ready" counts) relies on this check.
   * An exact balance must pass, one short in any single currency must fail, and currencies the
   * price omits must not matter, or a wipe-zeroed Credits balance would block Zenith Data research.
   */
  it('should afford exact balances, reject any single shortfall, and ignore omitted currencies', () => {
    const wallet: PlayerResources = { credits: 0, scrap: 0, polymer: 100, zenithData: 25 };
    expect(canAffordCost(wallet, { polymer: 100, zenithData: 25 })).toBe(true);
    expect(canAffordCost(wallet, { polymer: 100, zenithData: 26 })).toBe(false);
    expect(canAffordCost(wallet, { polymer: 101, zenithData: 25 })).toBe(false);
    expect(canAffordCost(BROKE, {})).toBe(true);
    expect(canAffordCost(BROKE, { credits: 1 })).toBe(false);
  });

  /**
   * WHY: Spending passes a negated cost to addResources. Zero or missing entries must stay out
   * of the delta so a negated price never writes `-0` or touches untouched currencies.
   */
  it('should negate only the non-zero entries of a cost', () => {
    expect(negateCost({ credits: 200, scrap: 100 })).toEqual({ credits: -200, scrap: -100 });
    expect(negateCost({ polymer: 0, zenithData: 5 })).toEqual({ zenithData: -5 });
    expect(negateCost({})).toEqual({});
  });

  /**
   * WHY: core_mechanics.md 6.7.1. Zenith Data is the only progress a failed run keeps, so the
   * formula must hold exactly, and corrupt telemetry (negative, NaN, Infinity, fractions) must
   * never award negative or runaway amounts.
   */
  it('should award 1 per kill plus 2 per cleared wave and clamp corrupt inputs to zero', () => {
    expect(computeZenithDataReward(0, 0)).toBe(0);
    expect(computeZenithDataReward(3, 2)).toBe(3 * ECONOMY_CONFIG.ZENITH_DATA_PER_KILL + 2 * ECONOMY_CONFIG.ZENITH_DATA_PER_WAVE);
    expect(computeZenithDataReward(3, 2)).toBe(7);
    expect(computeZenithDataReward(-4, -1)).toBe(0);
    expect(computeZenithDataReward(Number.NaN, Number.POSITIVE_INFINITY)).toBe(0);
    expect(computeZenithDataReward(2.9, 1.9)).toBe(2 * 1 + 1 * 2);
  });

  /**
   * WHY: The player chose "only a full squad wipe ends the run". Victory, any living drone,
   * or an empty deployment (no entities captured) must never erase a run.
   */
  it('should flag a wipe only on a lost strike where every deployed hull is at or below zero', () => {
    expect(isTotalSquadWipe(false, [0])).toBe(true);
    expect(isTotalSquadWipe(false, [0, -30, 0])).toBe(true);
    expect(isTotalSquadWipe(false, [0, 0.0001])).toBe(false);
    expect(isTotalSquadWipe(false, [])).toBe(false);
    expect(isTotalSquadWipe(true, [0, 0])).toBe(false);
  });

  /**
   * WHY: core_mechanics.md 6.7.4 fixes the escalating squad curve. Bay 1 is the free Starter
   * Kit, so it and out-of-range bays must have no price rather than a zero price.
   */
  it('should price Bays 2–5 on the 200/500/1000/2000 curve with Scrap at half and no price elsewhere', () => {
    expect([2, 3, 4, 5].map((bay) => getDroneFabricationCost(bay))).toEqual([
      { credits: 200, scrap: 100, polymer: 25 },
      { credits: 500, scrap: 250, polymer: 55 },
      { credits: 1000, scrap: 500, polymer: 105 },
      { credits: 2000, scrap: 1000, polymer: 188 }
    ]);
    for (const bay of [2, 3, 4, 5]) {
      const cost = getDroneFabricationCost(bay)!;
      expect(cost.scrap).toBe(cost.credits! / 2);
    }
    // 6.7.4: Polymer is 50% of each bay's research Polymer price (6.5, halved 2026-12-14), rounded; it was 25% of the old price, so the values did not move.
    for (const bay of [2, 3, 4, 5]) {
      const researchPolymer = DEFAULT_RESEARCH_PROJECT_DEFINITIONS.find((project) => project.unlockedBayNumber === bay)!.cost.polymer!;
      expect(getDroneFabricationCost(bay)!.polymer).toBe(Math.round(researchPolymer * 0.5));
    }
    expect(getDroneFabricationCost(1)).toBeNull();
    expect(getDroneFabricationCost(6)).toBeNull();
    expect(getDroneFabricationCost(2.5)).toBeNull();
  });

  /**
   * WHY: Pre-m3 saves lack zenithData, and hand-edited saves can hold strings, NaN, negatives,
   * or non-objects. Loading must always yield four finite, non-negative integers.
   */
  it('should sanitize legacy and corrupt persisted resources', () => {
    expect(sanitizeResources({ credits: 50, polymer: 10, scrap: 7 })).toEqual({
      credits: 50,
      polymer: 10,
      scrap: 7,
      zenithData: 0
    });
    expect(sanitizeResources({ credits: '50', polymer: Number.NaN, scrap: -3, zenithData: 4.7 })).toEqual({
      credits: 0,
      polymer: 0,
      scrap: 0,
      zenithData: 4
    });
    expect(sanitizeResources(null)).toEqual(BROKE);
    expect(sanitizeResources([1, 2, 3])).toEqual(BROKE);
  });

  /**
   * WHY: The user chose permanent-only research pricing. A Credits or Scrap price on any project
   * would make research unaffordable right after a wipe and break the two-tier split.
   */
  it('should price every Genesis research project in Polymer and Zenith Data only', () => {
    for (const project of DEFAULT_RESEARCH_PROJECT_DEFINITIONS) {
      expect(Object.keys(project.cost).sort(), project.id).toEqual(['polymer', 'zenithData']);
      expect(project.cost.polymer, project.id).toBeGreaterThan(0);
      expect(project.cost.zenithData, project.id).toBeGreaterThan(0);
    }
  });

  /** WHY: core_mechanics.md 6.8.3. The repair price rounds up, so any real deficit costs Scrap, and corrupt input costs none. */
  it('should price repair at half a Scrap per HP, rounded up, and ignore corrupt input', () => {
    expect(computeRepairScrapCost(36)).toBe(18);
    expect(computeRepairScrapCost(36.3)).toBe(19);
    expect(computeRepairScrapCost(0.1)).toBe(1);
    expect(computeRepairScrapCost(0)).toBe(0);
    expect(computeRepairScrapCost(-5)).toBe(0);
    expect(computeRepairScrapCost(Number.NaN)).toBe(0);
  });

  /** WHY: core_mechanics.md 6.8.2 table and defeat-salvage shape, including the floors. */
  it('should read fixed win loot per tier and derive floored defeat salvage', () => {
    expect(getWinLoot('Tier II (Moderate)')).toEqual({ credits: 150, scrap: 100, polymer: 30 });
    expect(computeDefeatSalvage('Tier I (Low)', 1)).toEqual({ credits: 10, scrap: 15 });
    expect(computeDefeatSalvage('Tier II (Moderate)', 1)).toEqual({ credits: 22, scrap: 25 });
    expect(computeDefeatSalvage('Tier III (High)', 1.4)).toEqual({ credits: 67, scrap: 77 });
  });

  /**
   * WHY: 6.8.2 says the table is the mean. Over many rolls each currency must average the table value
   * and never leave the +/-20% band, or research pacing (6.8.5) silently shifts.
   */
  it('should roll win loot inside the band with the table as the mean', () => {
    let state = 12345;
    const seeded = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const range = getWinLootRange('Tier II (Moderate)');
    const runs = 20000;
    const totals = { credits: 0, scrap: 0, polymer: 0 };
    for (let run = 0; run < runs; run++) {
      const loot = rollWinLoot('Tier II (Moderate)', seeded);
      for (const key of ['credits', 'scrap', 'polymer'] as const) {
        expect(loot[key]).toBeGreaterThanOrEqual(range.min[key]);
        expect(loot[key]).toBeLessThanOrEqual(range.max[key]);
        totals[key] += loot[key];
      }
    }
    expect(totals.credits / runs).toBeCloseTo(150, 0);
    expect(totals.scrap / runs).toBeCloseTo(100, 0);
    expect(totals.polymer / runs).toBeCloseTo(30, 0);
    expect(range.min.credits).toBe(120);
    expect(range.max.polymer).toBe(36);
  });
});
