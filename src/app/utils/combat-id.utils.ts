/**
 * Entity and projectile ids for a combat encounter.
 *
 * WHY: Hostile handedness (core_mechanics.md Sec 8.3) hashes the entity id, so random UUIDs made
 * a seeded fight differ run to run even with a seeded RNG. While a combat seed is active, ids come
 * from a per-encounter counter instead. Module state (not DI) because `ShurikenStatsService` is
 * also built with `new` in specs and the simulator, outside an injection context.
 */
let seededIdPrefix: string | null = null;
let seededIdCounter = 0;

/** Starts a deterministic id sequence for `seed`, or returns to random UUIDs with `null`. */
export function setCombatIdSeed(seed: number | null): void {
  seededIdPrefix = seed === null ? null : (seed >>> 0).toString(16);
  seededIdCounter = 0;
}

/** Unique token for an entity id: a UUID in live play, `<seed>-<n>` while a combat seed is active. */
export function createCombatIdToken(): string {
  if (seededIdPrefix === null) return crypto.randomUUID();
  seededIdCounter += 1;
  return `${seededIdPrefix}-${seededIdCounter}`;
}
