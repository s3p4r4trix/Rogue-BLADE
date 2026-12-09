import { CombatEntity, DroneCombatTelemetry } from '../models/combat-model';
import { GambitActionId, GambitRoutine } from '../models/gambit-model';

export interface DroneTelemetryDelta {
  damageDealt?: number;
  kills?: number;
  damageTaken?: number;
  hitsEvaded?: number;
  triggeredActionId?: GambitActionId;
  emergencyReboots?: number;
}

/**
 * Creates a zeroed per-drone combat telemetry accumulator for the start of an encounter.
 */
export function createEmptyDroneTelemetry(): DroneCombatTelemetry {
  return {
    damageDealt: 0,
    kills: 0,
    damageTaken: 0,
    hitsEvaded: 0,
    gambitsTriggered: 0,
    gambitCounts: {},
    emergencyReboots: 0
  };
}

/**
 * Returns an updated DroneCombatTelemetry object without mutating the input snapshot.
 * WHY: Pure simulation services update entities immutably each tick; centralizing accumulation
 * guarantees consistent initialization when test fixtures omit `entity.telemetry`.
 */
export function accumulateDroneTelemetry(
  current: DroneCombatTelemetry | undefined,
  delta: DroneTelemetryDelta
): DroneCombatTelemetry {
  const base = current ?? createEmptyDroneTelemetry();
  const nextCounts = delta.triggeredActionId
    ? {
        ...base.gambitCounts,
        [delta.triggeredActionId]: (base.gambitCounts[delta.triggeredActionId] ?? 0) + 1
      }
    : base.gambitCounts;

  return {
    damageDealt: base.damageDealt + (delta.damageDealt ?? 0),
    kills: base.kills + (delta.kills ?? 0),
    damageTaken: base.damageTaken + (delta.damageTaken ?? 0),
    hitsEvaded: base.hitsEvaded + (delta.hitsEvaded ?? 0),
    gambitsTriggered: base.gambitsTriggered + (delta.triggeredActionId ? 1 : 0),
    gambitCounts: nextCounts,
    emergencyReboots: base.emergencyReboots + (delta.emergencyReboots ?? 0)
  };
}

/**
 * Returns a shallow copy of the CombatEntity with accumulated telemetry applied.
 */
export function withEntityTelemetryDelta<T extends CombatEntity>(
  entity: T,
  delta: DroneTelemetryDelta
): T {
  return {
    ...entity,
    telemetry: accumulateDroneTelemetry(entity.telemetry, delta)
  };
}

/**
 * Resolves the highest-count Gambit action triggered during the strike, breaking ties by
 * routine priority order so the after-action summary reflects the drone's dominant rule.
 */
export function resolveTopGambitActionId(
  gambitCounts: Partial<Record<GambitActionId, number>> | undefined,
  gambits: GambitRoutine[] = []
): GambitActionId | null {
  if (!gambitCounts) return null;

  const priorityOrder = [...gambits]
    .sort((a, b) => a.priority - b.priority)
    .map((routine) => routine.action?.id)
    .filter((id): id is GambitActionId => !!id);

  const orderedActionIds: GambitActionId[] = [...priorityOrder];
  for (const key of Object.keys(gambitCounts) as GambitActionId[]) {
    if (!orderedActionIds.includes(key)) {
      orderedActionIds.push(key);
    }
  }

  let topActionId: GambitActionId | null = null;
  let topCount = 0;

  for (const actionId of orderedActionIds) {
    const count = gambitCounts[actionId] ?? 0;
    if (count > topCount) {
      topCount = count;
      topActionId = actionId;
    }
  }

  return topActionId;
}

/**
 * Computes a drone's rounded percentage share of total squad damage dealt.
 */
export function computeDamageSharePercent(damageDealt: number, totalSquadDamageDealt: number): number {
  if (totalSquadDamageDealt <= 0 || damageDealt <= 0) return 0;
  return Math.round((damageDealt / totalSquadDamageDealt) * 100);
}
