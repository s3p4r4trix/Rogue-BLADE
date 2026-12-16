import { describe, it, expect } from 'vitest';
import { CombatEntity, DroneCombatTelemetry } from '../models/combat-model';
import { GambitRoutine } from '../models/gambit-model';
import { accumulateDroneTelemetry, buildGambitImpactRows, createEmptyDroneTelemetry } from './combat-telemetry.utils';
import { computeAvoidedDamageCredit, resolveIncomingDamage } from './damage-math.utils';

const createTarget = (overrides: Partial<CombatEntity> = {}): CombatEntity =>
  ({
    id: 'drone',
    state: 'PATROLLING',
    damageImmunityTimer: 0,
    evasionBonus: 0,
    activeGambit: null,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0.1
    },
    ...overrides
  }) as unknown as CombatEntity;

const avoidedFor = (target: CombatEntity, roll: number, gross = 20) => {
  const actual = resolveIncomingDamage(target, gross, 'SLASHING', roll, 0);
  return { actual, credit: computeAvoidedDamageCredit(target, gross, 'SLASHING', roll, 0, actual) };
};

describe('computeAvoidedDamageCredit', () => {
  /**
   * WHY: Shield Flare's value is the hit it negated. The credit must equal the damage the same
   * hit would have dealt, or the readout would misreport what the rule saved.
   */
  it('credits Shield Flare with the exact damage an immunity block negated', () => {
    const target = createTarget({ damageImmunityTimer: 1 });
    const { actual, credit } = avoidedFor(target, 0.9);
    const unprotected = resolveIncomingDamage(createTarget(), 20, 'SLASHING', 0.9, 0);
    expect(actual.blockedByImmunity).toBe(true);
    expect(credit).toEqual({
      actionId: 'act_shield_flare',
      damageAvoided: unprotected.totalDamage,
      hitsAvoided: 1
    });
  });

  /**
   * WHY: Evasive Orbit adds +25% evasion on top of the hull's base evasion. A hit the base
   * evasion would have dodged anyway must earn the Gambit nothing, or the rule is over-credited.
   */
  it('credits the evasion bonus only for hits the base evasion would not have dodged', () => {
    const target = createTarget({
      evasionBonus: 0.25,
      activeGambit: { actionId: 'act_evasive_orbit', remainingDuration: 1 } as CombatEntity['activeGambit']
    });
    const baseDodge = avoidedFor(target, 0.05);
    const bonusDodge = avoidedFor(target, 0.3);
    expect(baseDodge.actual.evaded).toBe(true);
    expect(baseDodge.credit).toBeNull();
    expect(bonusDodge.actual.evaded).toBe(true);
    expect(bonusDodge.credit?.actionId).toBe('act_evasive_orbit');
    expect(bonusDodge.credit?.damageAvoided).toBeGreaterThan(0);
  });

  /**
   * WHY: Boundary of the evasion bonus. A roll exactly at the combined evasion still dodges,
   * and one just above it lands; the credit must follow the same boundary as the damage.
   */
  it('gives no credit when the hit lands', () => {
    const target = createTarget({
      evasionBonus: 0.25,
      activeGambit: { actionId: 'act_evasive_orbit', remainingDuration: 1 } as CombatEntity['activeGambit']
    });
    expect(avoidedFor(target, 0.35).credit?.hitsAvoided).toBe(1);
    expect(avoidedFor(target, 0.36).credit).toBeNull();
  });

  /**
   * WHY: Without an active Gambit's bonus, an evasion is plain luck. Crediting it to nobody
   * (or to a stale action) would invent impact for a rule that was not loaded.
   */
  it('gives no credit for evasion without an evasion bonus', () => {
    const target = createTarget({
      activeGambit: { actionId: 'act_hit_and_run', remainingDuration: 1 } as CombatEntity['activeGambit']
    });
    expect(avoidedFor(target, 0.05).credit).toBeNull();
  });

  /**
   * WHY: A zero-damage hit (gross 0, or immunity over nothing) saves nothing; a credit of
   * "1 hit avoided, 0 damage" would inflate the hit count without value.
   */
  it('gives no credit when the replayed hit would deal zero damage', () => {
    const target = createTarget({ damageImmunityTimer: 1 });
    expect(avoidedFor(target, 0.9, 0).credit).toBeNull();
  });
});

describe('gambit impact telemetry', () => {
  /**
   * WHY: Dealt and avoided figures are summed across a whole fight; each add must stack on the
   * same action without touching other actions or the fire counter.
   */
  it('accumulates impact per action and leaves other actions untouched', () => {
    let telemetry: DroneCombatTelemetry = createEmptyDroneTelemetry();
    telemetry = accumulateDroneTelemetry(telemetry, {
      impact: { actionId: 'act_shield_flare', damageAvoided: 12, hitsAvoided: 1 }
    });
    telemetry = accumulateDroneTelemetry(telemetry, {
      impact: { actionId: 'act_shield_flare', damageAvoided: 8, hitsAvoided: 1 }
    });
    telemetry = accumulateDroneTelemetry(telemetry, {
      impact: { actionId: 'act_hit_and_run', damageDealt: 30 }
    });
    expect(telemetry.gambitImpact['act_shield_flare']).toEqual({
      damageDealt: 0,
      damageAvoided: 20,
      hitsAvoided: 2
    });
    expect(telemetry.gambitImpact['act_hit_and_run']?.damageDealt).toBe(30);
    expect(telemetry.gambitsTriggered).toBe(0);
  });

  /**
   * WHY: Test fixtures and older snapshots omit `gambitImpact`; accumulation must initialise it
   * instead of throwing mid-fight.
   */
  it('tolerates telemetry that predates gambitImpact', () => {
    const legacy = { ...createEmptyDroneTelemetry(), gambitImpact: undefined } as unknown as DroneCombatTelemetry;
    const next = accumulateDroneTelemetry(legacy, {
      impact: { actionId: 'act_take_cover', damageDealt: 5 }
    });
    expect(next.gambitImpact['act_take_cover']?.damageDealt).toBe(5);
  });
});

describe('buildGambitImpactRows', () => {
  const routine = (priority: number, actionId: string): GambitRoutine =>
    ({ priority, action: { id: actionId } }) as unknown as GambitRoutine;

  /**
   * WHY: The report must read in the order the player programmed. An action that earned impact
   * without a recorded fire (for example a lingering immunity) must still appear, not vanish.
   */
  it('orders rows by routine priority and includes impact-only actions', () => {
    const telemetry: DroneCombatTelemetry = {
      ...createEmptyDroneTelemetry(),
      gambitCounts: { act_evasive_orbit: 2, act_hit_and_run: 5 },
      gambitImpact: { act_shield_flare: { damageDealt: 0, damageAvoided: 9.6, hitsAvoided: 1 } }
    };
    const rows = buildGambitImpactRows(telemetry, [
      routine(2, 'act_hit_and_run'),
      routine(1, 'act_evasive_orbit')
    ]);
    expect(rows.map((row) => row.actionId)).toEqual([
      'act_evasive_orbit',
      'act_hit_and_run',
      'act_shield_flare'
    ]);
    expect(rows[2]).toMatchObject({ fires: 0, damageAvoided: 10, hitsAvoided: 1 });
  });

  /**
   * WHY: A drone that fired nothing or has no telemetry must give an empty list so the report
   * hides the section instead of rendering an empty table.
   */
  it('returns an empty list without telemetry or activity', () => {
    expect(buildGambitImpactRows(undefined, [])).toEqual([]);
    expect(buildGambitImpactRows(createEmptyDroneTelemetry(), [routine(1, 'act_hit_and_run')])).toEqual([]);
  });
});
