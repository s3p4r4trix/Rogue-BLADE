import { describe, expect, it } from 'vitest';
import { ComputedShurikenStats } from '../services/shuriken-stats.service';
import { computeStatDeltas } from './part-swap-preview.utils';

const BASE_STATS: ComputedShurikenStats = {
  maxHp: 100,
  maxShields: 0,
  shieldRegenRate: 0,
  shieldEnergyCostPerRegen: 0,
  armorValue: 5,
  evasionRate: 0.05,
  stealthValue: 10,
  weight: 200,
  topSpeed: 340,
  acceleration: 620,
  maxEnergy: 100,
  energyRegen: 10,
  energyDrain: 3,
  bladeEnergyCost: 0,
  baseDamage: 20,
  damageType: 'KINETIC',
  critChance: 0.05,
  critMultiplier: 1.5,
  critArmorPenetration: 0,
  sensorRange: 300,
  canBypassObstacleLOS: false,
  routineCapacity: 2,
  effectiveReactionTime: 0.5,
  isDeployable: true,
  validationErrors: [],
};

describe('computeStatDeltas', () => {
  /**
   * WHY: Comparing the equipped part with itself must show "No stat change", not a row of
   * "+0" chips. Identical builds must produce no deltas at all.
   */
  it('returns no deltas for identical stats', () => {
    expect(computeStatDeltas(BASE_STATS, { ...BASE_STATS })).toEqual([]);
  });

  /**
   * WHY: Chips must read like the Stats panel rows they change: signed numbers in the panel's
   * units, with percent stats shown in points, and a true minus sign for losses.
   */
  it('formats signed changes in Stats panel units', () => {
    const deltas = computeStatDeltas(BASE_STATS, {
      ...BASE_STATS,
      maxHp: 112,
      topSpeed: 310,
      evasionRate: 0.15,
      sensorRange: 350,
    });
    expect(deltas.map((delta) => delta.text)).toEqual(['+12 HP', '+10% evasion', '−30 u/s', '+50u range']);
  });

  /**
   * WHY: More weight and slower reaction are losses even though the numbers go up. A chip that
   * showed "+15 kg" in the improvement color would mislead the player into a heavier build.
   */
  it('treats higher weight and higher reaction time as worse', () => {
    const deltas = computeStatDeltas(BASE_STATS, { ...BASE_STATS, weight: 216.5, effectiveReactionTime: 0.45 });
    const weight = deltas.find((delta) => delta.key === 'weight')!;
    // Weight keeps one decimal, like the Stats panel's "54.5 kg".
    expect(weight.text).toBe('+16.5 kg');
    const reaction = deltas.find((delta) => delta.key === 'effectiveReactionTime')!;
    expect(weight.isImprovement).toBe(false);
    expect(reaction.text).toBe('−0.05s reaction');
    expect(reaction.isImprovement).toBe(true);
  });

  /**
   * WHY: Floating-point noise (0.1 + 0.2 style drift in derived stats) must not surface as
   * "+0 HP" or "−0.00s" chips. Changes below display precision are dropped.
   */
  it('drops changes that round to zero at display precision', () => {
    const deltas = computeStatDeltas(BASE_STATS, {
      ...BASE_STATS,
      maxHp: 100.0000001,
      effectiveReactionTime: 0.5 + 1 / 3000,
    });
    expect(deltas).toEqual([]);
  });

  /**
   * WHY: Net energy is what the Stats panel shows, so a reactor that raises regen and an engine
   * that raises drain by the same amount must cancel out rather than show two chips.
   */
  it('previews net energy rather than regen and drain separately', () => {
    expect(computeStatDeltas(BASE_STATS, { ...BASE_STATS, energyRegen: 15, energyDrain: 8 })).toEqual([]);
    const deltas = computeStatDeltas(BASE_STATS, { ...BASE_STATS, energyDrain: 10 });
    expect(deltas.map((delta) => delta.text)).toEqual(['−7 EU/s']);
  });

  /**
   * WHY: A broken candidate build can yield NaN or Infinity in derived stats. Those must never
   * render as "NaN" chips; the picker shows "Cannot deploy" instead.
   */
  it('ignores non-finite values', () => {
    expect(computeStatDeltas(BASE_STATS, { ...BASE_STATS, topSpeed: Number.NaN, maxHp: Number.POSITIVE_INFINITY })).toEqual([]);
  });

  /**
   * WHY: The Sharpened Edge's advantage is that hits are free. If the picker hid per-hit energy,
   * the Vibro-Blade would look like a pure upgrade and the Edge would read as a trap.
   */
  it('shows per-hit blade energy as a cost', () => {
    const vibro = computeStatDeltas(BASE_STATS, { ...BASE_STATS, bladeEnergyCost: 5 });
    expect(vibro).toMatchObject([{ key: 'bladeEnergyCost', text: '+5 EU/hit', isImprovement: false }]);
  });

  /**
   * WHY: Some parts earn their slot through an ability, not a number (the Terahertz Array sees
   * through cover). Without a chip the picker would show such a part as nothing but red losses.
   */
  it('shows gained and lost abilities as chips', () => {
    const gained = computeStatDeltas(BASE_STATS, { ...BASE_STATS, canBypassObstacleLOS: true });
    expect(gained).toMatchObject([{ key: 'canBypassObstacleLOS', text: '+sees through cover', isImprovement: true }]);
    const lost = computeStatDeltas({ ...BASE_STATS, canBypassObstacleLOS: true }, BASE_STATS);
    expect(lost).toMatchObject([{ key: 'canBypassObstacleLOS', text: '−sees through cover', isImprovement: false }]);
  });

  /**
   * WHY: Armor blocks a share of each hit and caps at 75%. Raw armor chips promised gains that
   * never happen past the cap (Neutronium on Disc to Sphere showed "+24 armor" for 0% more
   * protection), so chips must show the change in share blocked.
   */
  it('previews armor as share blocked and hides gains past the cap', () => {
    const lightToMid = computeStatDeltas(BASE_STATS, { ...BASE_STATS, armorValue: 25 });
    expect(lightToMid.map((delta) => delta.text)).toEqual(['+33% blocked']); // 17% -> 50%
    expect(lightToMid[0].isImprovement).toBe(true);

    const pastCap = computeStatDeltas({ ...BASE_STATS, armorValue: 78 }, { ...BASE_STATS, armorValue: 102 });
    expect(pastCap).toEqual([]);
  });
});

