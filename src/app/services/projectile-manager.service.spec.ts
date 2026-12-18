import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { CombatEntity, CombatEventPayload } from '../models/combat-model';
import { CombatStore } from './combat-store';
import { ProjectileManagerService } from './projectile-manager.service';

describe('ProjectileManagerService Arc Lash resolution', () => {
  let service: ProjectileManagerService;
  let emittedEvents: CombatEventPayload[];
  let overdriveMult: number;

  const createEntity = (overrides: Partial<CombatEntity> = {}): CombatEntity => ({
    id: 'p-drone',
    name: 'Drone',
    type: 'PLAYER',
    position: { x: 480, y: 400 },
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 300,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 0,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 200,
      acceleration: 100,
      weight: 50,
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0,
      critMultiplier: 1.5
    },
    state: 'PURSUING',
    stateTimer: 0.7,
    retaliationTimer: 0,
    radius: 12,
    color: '#06b6d4',
    hitFlash: 0,
    gambits: [],
    ...overrides
  });

  const createWarden = (targetId: string | undefined = 'p-drone'): CombatEntity =>
    createEntity({
      id: 'e-warden',
      name: 'Zenith EMP Warden',
      type: 'ENEMY',
      archetype: 'EMP_WARDEN',
      position: { x: 400, y: 400 },
      z: 20,
      state: 'SHOOTING',
      arcLashTargetId: targetId,
      stats: { ...createEntity().stats, baseDamage: 0, damageType: 'EMP', arcLashDamage: 10 }
    });

  const lash = (entities: CombatEntity[]) => {
    const result = service.executeArcLash('e-warden', entities);
    return {
      warden: result.find((entity) => entity.id === 'e-warden')!,
      drone: result.find((entity) => entity.id === 'p-drone')!
    };
  };

  beforeEach(() => {
    emittedEvents = [];
    overdriveMult = 1;
    TestBed.configureTestingModule({
      providers: [
        ProjectileManagerService,
        {
          provide: CombatStore,
          useValue: {
            addLog: vi.fn(),
            emitCombatEvent: vi.fn((event: CombatEventPayload) => emittedEvents.push(event)),
            overdriveDamageMult: vi.fn(() => overdriveMult),
            projectiles: vi.fn(() => []),
            obstacles: vi.fn(() => []),
            setProjectiles: vi.fn(),
            addPulse: vi.fn()
          }
        }
      ]
    });
    service = TestBed.inject(ProjectileManagerService);
  });

  /**
   * WHY: The lash is the Warden's only hull damage. An unarmored, unshielded drone must lose exactly
   * arcLashDamage HP, and the mark must clear so the same lash never resolves twice.
   */
  it('should deal arcLashDamage ENERGY damage and clear the mark', () => {
    const { warden, drone } = lash([createWarden(), createEntity()]);
    expect(drone.stats.hp).toBe(90);
    expect(drone.hitFlash).toBeGreaterThan(0);
    expect(warden.arcLashTargetId).toBeUndefined();
    expect(warden.telemetry?.damageDealt).toBe(10);
    expect(drone.telemetry?.damageTaken).toBe(10);
  });

  /**
   * WHY: The stunned multiplier is the whole pulse synergy. A drone stunned by the pulse must take
   * double damage, and the lash must not knock it out of STUNNED.
   */
  it('should double damage against a STUNNED drone and keep it stunned', () => {
    const { drone } = lash([createWarden(), createEntity({ state: 'STUNNED' })]);
    expect(drone.stats.hp).toBe(100 - 10 * COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN.arcLashStunnedDamageMult);
    expect(drone.state).toBe('STUNNED');
  });

  /**
   * WHY: Shield Flare is documented counterplay. An immune drone must take zero damage while the
   * mark still clears so the Warden does not retry the same lash every tick.
   */
  it('should be fully blocked by Shield Flare immunity', () => {
    const { warden, drone } = lash([createWarden(), createEntity({ damageImmunityTimer: 0.5 })]);
    expect(drone.stats.hp).toBe(100);
    expect(warden.arcLashTargetId).toBeUndefined();
  });

  /**
   * WHY: The impact readout must credit Shield Flare with the exact hit it negated, through the
   * live projectile pipeline and not only the pure helper; otherwise the report shows 0 avoided.
   */
  it('credits Shield Flare with the lash damage it negated', () => {
    const { drone } = lash([createWarden(), createEntity({ damageImmunityTimer: 0.5 })]);
    expect(drone.telemetry?.gambitImpact['act_shield_flare']).toEqual({
      damageDealt: 0,
      damageAvoided: 10,
      hitsAvoided: 1
    });
    expect(drone.telemetry?.damageTaken).toBe(0);
  });

  /**
   * WHY: Damage dealt while a Gambit is active is attributed to that action; a hit landed with no
   * active Gambit must not be attributed to any action.
   */
  it('attributes dealt damage to the active Gambit only', () => {
    const active = createWarden();
    active.activeGambit = { actionId: 'act_hit_and_run', remainingDuration: 1 } as CombatEntity['activeGambit'];
    const withGambit = lash([active, createEntity()]);
    expect(withGambit.warden.telemetry?.gambitImpact['act_hit_and_run']?.damageDealt).toBe(10);
    const without = lash([createWarden(), createEntity()]);
    expect(without.warden.telemetry?.gambitImpact).toEqual({});
  });

  /**
   * WHY: The lash goes through the unified pipeline, so ENERGY hits shields at 2.0x and armor
   * shrinks hull damage by its ratio. Heavy hulls blunting the lash (25 armor halves it) is an
   * intended trade-off, but never to zero.
   */
  it('should hit shields at 2x and halve hull damage at 25 armor', () => {
    const shielded = lash([
      createWarden(),
      createEntity({ stats: { ...createEntity().stats, shields: 50, maxShields: 50 } })
    ]).drone;
    expect(shielded.stats.shields).toBe(30);
    expect(shielded.stats.hp).toBe(100);

    const armored = lash([
      createWarden(),
      createEntity({ stats: { ...createEntity().stats, armorValue: 25 } })
    ]).drone;
    expect(armored.stats.hp).toBe(95); // 10 * (1 - 25/50) = 5
  });

  /**
   * WHY: Overdrive multiplies all incoming combat damage (core_mechanics overdrive rule); the lash
   * must not be the one damage source that ignores it.
   */
  it('should apply the overdrive damage multiplier', () => {
    overdriveMult = 1.5;
    const { drone } = lash([createWarden(), createEntity()]);
    expect(drone.stats.hp).toBe(85);
  });

  /**
   * WHY: Reactive awareness: a patrolling drone hit by the lash must turn to engage the Warden
   * instead of wandering off, matching how projectile hits behave.
   */
  it('should switch a PATROLLING drone to PURSUING toward the Warden', () => {
    const { drone } = lash([createWarden(), createEntity({ state: 'PATROLLING' })]);
    expect(drone.state).toBe('PURSUING');
    expect(drone.stateTimer).toBe(0);
    expect(drone.lastSeenPos).toEqual({ x: 400, y: 400 });
  });

  /**
   * WHY: The target can die or withdraw between marking (entity pass) and resolution (Phase 2),
   * e.g. from a projectile earlier in the tick. Lashing it would add phantom damage and kills.
   */
  it('should do nothing but clear the mark when the target is dead, withdrawn, or missing', () => {
    const dead = lash([
      createWarden(),
      createEntity({ stats: { ...createEntity().stats, hp: 0 } })
    ]);
    expect(dead.drone.stats.hp).toBe(0);
    expect(dead.warden.arcLashTargetId).toBeUndefined();

    const withdrawn = lash([createWarden(), createEntity({ state: 'WITHDRAWN' })]);
    expect(withdrawn.drone.stats.hp).toBe(100);

    const missing = service.executeArcLash('e-warden', [createWarden('p-ghost')]);
    expect(missing[0].arcLashTargetId).toBeUndefined();
    expect(emittedEvents).toHaveLength(0);
  });

  /**
   * WHY: A lash that kills must count as a Warden kill exactly once, and only when HP crosses 0.
   */
  it('should credit a kill when the lash drops the drone to 0 HP', () => {
    const { warden, drone } = lash([
      createWarden(),
      createEntity({ stats: { ...createEntity().stats, hp: 10 } })
    ]);
    expect(drone.stats.hp).toBe(0);
    expect(warden.telemetry?.kills).toBe(1);
  });

  /**
   * WHY: The renderer needs an ARC_LASH event with both endpoints to draw the bolt; without it the
   * hitscan damage is invisible to the player.
   */
  it('should emit an ARC_LASH event from Warden to target followed by a HIT event', () => {
    lash([createWarden(), createEntity()]);
    expect(emittedEvents[0]).toEqual({
      type: 'ARC_LASH',
      fromX: 400,
      fromY: 400,
      fromZ: 20,
      toX: 480,
      toY: 400,
      toZ: 25
    });
    expect(emittedEvents[1]).toMatchObject({ type: 'HIT', damageType: 'ENERGY', totalDamage: 10 });
  });

  /**
   * WHY: An unknown source id (Warden destroyed mid-tick) must be a safe no-op, not a crash.
   */
  it('should return entities unchanged for an unknown source id', () => {
    const entities = [createEntity()];
    expect(service.executeArcLash('e-missing', entities)).toEqual(entities);
  });
});
