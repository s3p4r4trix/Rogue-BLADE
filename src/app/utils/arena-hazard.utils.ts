import { ARENA_HAZARD_LABELS } from '../constants/arena-layout-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ArenaHazardKind, ArenaHazardZone, CombatEntity, Vector2D } from '../models/combat-model';

/**
 * Lists the hazard kinds whose zone contains `position` (core_mechanics.md Section 8.17). Zones
 * never overlap, so each kind appears at most once and effects never stack.
 */
export function getHazardKindsAt(position: Vector2D, hazards: readonly ArenaHazardZone[]): ArenaHazardKind[] {
  return hazards
    .filter((zone) => Math.hypot(position.x - zone.center.x, position.y - zone.center.y) <= zone.radius)
    .map((zone) => zone.kind);
}

/** True when the engine recorded the unit inside a zone of `kind` at the start of this tick. */
export function isInsideHazard(entity: CombatEntity, kind: ArenaHazardKind): boolean {
  return entity.activeHazards?.includes(kind) ?? false;
}

/**
 * Sensor range before the stealth penalty. Every sensor consumer reads it here so a jammed unit is
 * blinded the same way for target locks, incoming-fire triggers, and the radar overlay ring.
 */
export function resolveSensorRange(entity: CombatEntity): number {
  const baseRange = entity.stats.sensorRange || COMBAT_CONFIG.RANGES.RADAR_RANGE;
  return isInsideHazard(entity, 'EMP_JAMMER') ? baseRange * COMBAT_CONFIG.HAZARDS.JAMMER_SENSOR_RANGE_MULT : baseRange;
}

/**
 * HUD phrases such as `2 jammers` and `1 gravity well`, in a fixed kind order, so the player can
 * tell what the floor will do before the first contact.
 */
export function describeHazardCounts(hazards: readonly ArenaHazardZone[]): string[] {
  const kinds = Object.keys(ARENA_HAZARD_LABELS) as ArenaHazardKind[];
  return kinds
    .map((kind) => ({ kind, count: hazards.filter((zone) => zone.kind === kind).length }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => `${count} ${ARENA_HAZARD_LABELS[kind]}${count === 1 ? '' : 's'}`);
}
