import { AntiGravEngine, HullMaterial, Shuriken } from '../models/hardware-model';

/**
 * Max hull HP of a hull plus engine pair (core_mechanics.md Section 1: armored engine housings
 * add to the hull). One definition shared by stat calculation and hull-HP clamping, so the stored
 * HP can never be compared against a different maximum than the one combat uses.
 */
export function computeMaxHullHp(hull: HullMaterial | null, engine: AntiGravEngine | null): number {
  return (hull?.maxHp || 0) + (engine?.maxHpBonus ?? 0);
}

/**
 * Current hull HP of a drone, clamped into `[0, maxHp]` (Section 6.8.3). A missing `hp` means a full
 * hull, which is how every save from before persistent damage loads. Non-finite values heal to full
 * rather than propagating NaN into combat.
 */
export function resolveHullHp(drone: Pick<Shuriken, 'hp'>, maxHp: number): number {
  const stored = drone.hp;
  if (stored === undefined || !Number.isFinite(stored)) return maxHp;
  return Math.min(maxHp, Math.max(0, stored));
}
