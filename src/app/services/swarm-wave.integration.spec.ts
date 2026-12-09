import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { AVAILABLE_ACTIONS, AVAILABLE_TRIGGERS } from '../data/hardware-inventory.data';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { CollisionResolverService } from './collision-resolver.service';
import { ProjectileManagerService } from './projectile-manager.service';
import { SensorService } from './sensor.service';

describe('Swarm AI, Multi-Enemy Waves & Withdrawal Integration', () => {
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;

  const createDrone = (id: string, overrides: Partial<CombatEntity> = {}): CombatEntity => ({
    id,
    name: `Drone-${id}`,
    type: 'PLAYER',
    position: { x: 400, y: 700 },
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: -Math.PI / 2,
    radius: 12,
    color: '#06b6d4',
    state: 'PATROLLING',
    squadRole: 'SOLO',
    gambits: [],
    gambitCooldowns: {},
    gambitEvalTimer: 0.2,
    activeGambit: null,
    damageImmunityTimer: 0,
    evasionBonus: 0,
    stateTimer: 0,
    retaliationTimer: 0,
    hitFlash: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 230,
      acceleration: 230,
      weight: 100,
      baseDamage: 25,
      damageType: 'SLASHING',
      critChance: 0,
      critMultiplier: 1.5,
      effectiveReactionTime: 0.2,
      baseEffectiveReactionTime: 0.25
    },
    ...overrides
  });

  const sampleMission: MissionContract = {
    id: 'm-wave',
    targetName: 'Zenith Bastion',
    description: 'Multi-wave test',
    difficulty: 'Tier II (Moderate)',
    durationSeconds: 180,
    expectedResistance: 'Balanced Defense',
    enemyTypeId: 'GUARDIAN_UNIT',
    totalWaves: 2,
    potentialLoot: {
      polymerMin: 100,
      polymerMax: 100,
      scrapMin: 100,
      scrapMax: 100,
      creditsBonus: 200
    }
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CombatStore);
    engine = TestBed.inject(CombatEngineService);
    store.reset();
  });

  /**
   * WHY: core_mechanics.md Sec 6.4 requires multi-wave progression to clear stale projectiles,
   * wait 1.5s, spawn the next wave, and complete victory only after the final wave falls.
   */
  it('should progress through multi-enemy waves with 1.5s transition and clear stale projectiles', () => {
    const drone = createDrone('p1');
    engine.initializeEncounter([drone], sampleMission, 0, [], [
      ['SCYTHE_DRONE'],
      ['GUARDIAN_UNIT', 'SCYTHE_DRONE']
    ]);

    expect(store.currentWave()).toBe(1);
    expect(store.totalWaves()).toBe(2);
    expect(store.enemyEntities().length).toBe(1);

    // Simulate Wave 1 enemy defeat via lethal player projectile + an unrelated stale projectile
    const wave1Enemy = store.enemyEntities()[0];
    store.updateEntity(wave1Enemy.id, { stats: { ...wave1Enemy.stats, hp: 1, maxShields: 0, shields: 0, evasionRate: 0 } });
    store.setProjectiles([
      {
        id: 'kill-proj',
        position: { ...wave1Enemy.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: 'p1',
        sourceType: 'PLAYER',
        radius: 5
      },
      {
        id: 'stale-proj',
        position: { x: 400, y: 300 },
        velocity: { x: 0, y: 100 },
        damage: 10,
        damageType: 'ENERGY',
        sourceId: 'e-dead',
        sourceType: 'ENEMY',
        radius: 3
      }
    ]);

    engine.updateTick(0.1);
    expect(store.wavesCleared()).toBe(1);
    expect(store.waveTransitionTimer()).toBeCloseTo(1.5, 5);
    expect(store.projectiles().length).toBe(0);
    expect(store.isFinished()).toBe(false);

    // Advance 1.5s transition -> Wave 2 spawns
    engine.updateTick(1.0);
    expect(store.currentWave()).toBe(1);
    engine.updateTick(0.5);
    expect(store.currentWave()).toBe(2);
    expect(store.enemyEntities().length).toBe(2);

    // Defeat Wave 2 via lethal projectiles -> Victory
    const wave2Projectiles = store.enemyEntities().map((enemy, idx) => {
      store.updateEntity(enemy.id, { stats: { ...enemy.stats, hp: 1, maxShields: 0, shields: 0, evasionRate: 0 } });
      return {
        id: `kill-w2-${idx}`,
        position: { ...enemy.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY' as const,
        sourceId: 'p1',
        sourceType: 'PLAYER' as const,
        radius: 5
      };
    });
    store.setProjectiles(wave2Projectiles);
    engine.updateTick(0.1);
    expect(store.wavesCleared()).toBe(2);
    expect(store.isFinished()).toBe(true);
    expect(store.success()).toBe(true);
  });

  /**
   * WHY: core_mechanics.md Sec 2.H distinguishes Master destruction (5.0s Chaos Mode then SOLO)
   * from Master WITHDRAWN (immediate clean SOLO revert without Chaos Mode).
   */
  it('should trigger 5.0s Chaos Mode on Master death and clean SOLO revert on Master WITHDRAWN', () => {
    const master = createDrone('master', {
      squadRole: 'MASTER',
      iffAccuracy: 95,
      stats: { ...createDrone('m').stats, hp: 100 }
    });
    const slave = createDrone('slave', {
      squadRole: 'SLAVE',
      masterId: 'master',
      stats: {
        ...createDrone('s').stats,
        effectiveReactionTime: 0.2125,
        baseEffectiveReactionTime: 0.25
      }
    });

    engine.initializeEncounter([master, slave], sampleMission, 0, [], [['SCYTHE_DRONE']]);

    // Case A: Master destroyed mid-tick by hostile projectile -> 5.0s Chaos Mode -> expires to SOLO
    const enemy = store.enemyEntities()[0];
    store.updateEntity('master', { stats: { ...master.stats, hp: 1 } });
    store.setProjectiles([
      {
        id: 'master-kill',
        position: { ...master.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: enemy.id,
        sourceType: 'ENEMY',
        radius: 5
      }
    ]);
    engine.updateTick(0.1);
    let updatedSlave = store.entities().find((e) => e.id === 'slave')!;
    expect(updatedSlave.chaosTimer).toBe(5.0);
    expect(updatedSlave.stats.effectiveReactionTime).toBeCloseTo(0.25, 5);

    engine.updateTick(5.0);
    updatedSlave = store.entities().find((e) => e.id === 'slave')!;
    expect(updatedSlave.chaosTimer).toBe(0);
    expect(updatedSlave.squadRole).toBe('SOLO');
    expect(updatedSlave.masterId).toBeUndefined();

    // Case B: Master FLEEING at arena edge extracts to WITHDRAWN -> clean SOLO revert without Chaos Mode
    engine.initializeEncounter([master, slave], sampleMission, 0, [], [['SCYTHE_DRONE']]);
    store.updateEntity('master', {
      state: 'FLEEING',
      position: { x: 15, y: 400 },
      stats: { ...master.stats, hp: 10 }
    });
    engine.updateTick(0.05);
    updatedSlave = store.entities().find((e) => e.id === 'slave')!;
    expect(updatedSlave.chaosTimer).toBe(0);
    expect(updatedSlave.squadRole).toBe('SOLO');
    expect(updatedSlave.masterId).toBeUndefined();
    expect(updatedSlave.stats.effectiveReactionTime).toBeCloseTo(0.25, 5);
  });

  /**
   * WHY: core_mechanics.md Sec 8.9 requires < 20% HP withdrawal only when >= 2 active drones remain,
   * extracting at <= 30u from arena edge, while the last active drone fights to 0 HP.
   */
  it('should withdraw < 20% HP squad drone at edge and keep last active drone fighting', () => {
    const lowDrone = createDrone('p1', {
      position: { x: 20, y: 400 },
      stats: { ...createDrone('p1').stats, hp: 15, maxHp: 100 }
    });
    const healthyDrone = createDrone('p2', {
      position: { x: 400, y: 700 },
      stats: { ...createDrone('p2').stats, hp: 100, maxHp: 100 }
    });

    engine.initializeEncounter([lowDrone, healthyDrone], sampleMission, 0, [], [['SCYTHE_DRONE']]);

    // Tick 1 triggers FLEEING; boundary extraction runs immediately since x=20 <= 30
    engine.updateTick(0.05);
    const withdrawn = store.entities().find((e) => e.id === 'p1')!;
    expect(withdrawn.state).toBe('WITHDRAWN');
    expect(store.activePlayerEntities().length).toBe(1);

    // Now drop remaining drone below 20% HP -> must NOT withdraw
    const lastDrone = store.entities().find((e) => e.id === 'p2')!;
    store.updateEntity('p2', {
      position: { x: 10, y: 400 },
      stats: { ...lastDrone.stats, hp: 10 }
    });
    engine.updateTick(0.05);
    const updatedLast = store.entities().find((e) => e.id === 'p2')!;
    expect(updatedLast.state).not.toBe('FLEEING');
    expect(updatedLast.state).not.toBe('WITHDRAWN');
  });

  /**
   * WHY: Multi-enemy squads firing projectiles must not damage friendly Zenith units.
   */
  it('should prevent enemy-on-enemy friendly fire in multi-enemy waves', () => {
    const drone = createDrone('p1', { position: { x: 400, y: 700 } });
    engine.initializeEncounter([drone], sampleMission, 0, [], [['GUARDIAN_UNIT', 'SCYTHE_DRONE']]);

    const [enemy1, enemy2] = store.enemyEntities();
    store.setProjectiles([
      {
        id: 'enemy-proj',
        position: { ...enemy2.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: enemy1.id,
        sourceType: 'ENEMY',
        radius: 5
      }
    ]);

    engine.updateTick(0.016);
    const updatedEnemy2 = store.enemyEntities().find((e) => e.id === enemy2.id)!;
    expect(updatedEnemy2.stats.hp).toBe(enemy2.stats.maxHp);
  });

  /**
   * WHY: Master death must immediately clear Slave activeGambit/evasionBonus/iffGlitchTimer,
   * keep Gambits suspended mid-countdown, resume after 5.0s SOLO revert, and leave SOLO/WITHDRAWN/
   * dead/other-Master drones untouched.
   */
  it('should isolate Chaos Mode state wipe and 5.0s Gambit resumption to living Slaves of the fallen Master', () => {
    const gambits = [
      {
        priority: 1,
        trigger: AVAILABLE_TRIGGERS.find((t) => t.id === 'trig_target_acquired')!,
        action: AVAILABLE_ACTIONS.find((a) => a.id === 'act_evasive_orbit')!
      }
    ];
    const masterA = createDrone('master-a', { squadRole: 'MASTER', iffAccuracy: 95, position: { x: 150, y: 700 } });
    const masterB = createDrone('master-b', { squadRole: 'MASTER', iffAccuracy: 95, position: { x: 600, y: 700 } });
    const slaveA = createDrone('slave-a', {
      squadRole: 'SLAVE',
      masterId: 'master-a',
      position: { x: 400, y: 250 },
      gambitEvalTimer: 0,
      iffGlitchTimer: 0.4,
      evasionBonus: 0.25,
      activeGambit: { actionId: 'act_evasive_orbit', remainingDuration: 1.5 },
      gambits,
      stats: { ...createDrone('sa').stats, sensorRange: 2000 }
    });
    const withdrawnSlaveA = createDrone('slave-a-out', {
      squadRole: 'SLAVE',
      masterId: 'master-a',
      state: 'WITHDRAWN',
      position: { x: 15, y: 400 }
    });
    const slaveB = createDrone('slave-b', { squadRole: 'SLAVE', masterId: 'master-b', position: { x: 500, y: 700 }, gambits });
    const solo = createDrone('solo', { squadRole: 'SOLO', position: { x: 350, y: 700 }, gambits });

    engine.initializeEncounter(
      [masterA, masterB, slaveA, withdrawnSlaveA, slaveB, solo],
      sampleMission,
      0,
      [],
      [['SCYTHE_DRONE']]
    );

    const enemy = store.enemyEntities()[0];
    store.updateEntity(enemy.id, { stats: { ...enemy.stats, hp: 5000, maxHp: 5000 } });
    store.updateEntity('master-a', { stats: { ...masterA.stats, hp: 1 } });
    store.setProjectiles([
      {
        id: 'kill-master-a',
        position: { ...masterA.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: enemy.id,
        sourceType: 'ENEMY',
        radius: 5
      }
    ]);

    engine.updateTick(0.1);
    const midSlaveA = store.entities().find((e) => e.id === 'slave-a')!;
    expect(midSlaveA.chaosTimer).toBe(5.0);
    expect(midSlaveA.activeGambit).toBeNull();
    expect(midSlaveA.evasionBonus).toBe(0);
    expect(midSlaveA.iffGlitchTimer).toBe(0);
    expect(store.entities().find((e) => e.id === 'slave-a-out')!.chaosTimer ?? 0).toBe(0);
    expect(store.entities().find((e) => e.id === 'slave-b')!.chaosTimer ?? 0).toBe(0);
    expect(store.entities().find((e) => e.id === 'solo')!.chaosTimer ?? 0).toBe(0);

    // Mid-countdown (2.5s): Gambits still suspended
    engine.updateTick(2.5);
    const halfChaos = store.entities().find((e) => e.id === 'slave-a')!;
    expect(halfChaos.chaosTimer).toBeCloseTo(2.5, 2);
    expect(halfChaos.activeGambit).toBeNull();

    // Expire remaining 2.5s -> reverts to SOLO, then next tick resumes Gambit evaluation
    engine.updateTick(2.6);
    engine.updateTick(0.25);
    const recovered = store.entities().find((e) => e.id === 'slave-a')!;
    expect(recovered.chaosTimer).toBe(0);
    expect(recovered.squadRole).toBe('SOLO');
    expect(recovered.activeGambit?.actionId).toBe('act_evasive_orbit');
  });

  /**
   * WHY: Emergency withdrawal must not fire at exact 20% HP, must wait for <=30u edge distance,
   * must prevent simultaneous extraction of the last 2 active drones, and WITHDRAWN drones must
   * remain immune to sensors/projectiles/AoE/collisions across waves until defeat at 0 active.
   */
  it('should enforce withdrawal thresholds, simultaneous guard, WITHDRAWN immunity, wave regen, and mid-wave defeat', () => {
    const sensorService = TestBed.inject(SensorService);
    const projectileManager = TestBed.inject(ProjectileManagerService);
    const collisionResolver = TestBed.inject(CollisionResolverService);

    const exact20 = createDrone('p1', {
      position: { x: 400, y: 400 },
      stats: { ...createDrone('p1').stats, hp: 20, maxHp: 100 }
    });
    const lowMidArena = createDrone('p2', {
      position: { x: 400, y: 400 },
      stats: { ...createDrone('p2').stats, hp: 19, maxHp: 100 }
    });
    engine.initializeEncounter([exact20, lowMidArena], sampleMission, 0, [], [['SCYTHE_DRONE'], ['SCYTHE_DRONE']]);

    engine.updateTick(0.05);
    expect(store.entities().find((e) => e.id === 'p1')!.state).not.toBe('FLEEING');
    expect(store.entities().find((e) => e.id === 'p2')!.state).toBe('FLEEING');

    // Simultaneous fleeing guard: both at edge -> only first extracts, second cancels to PATROLLING
    store.updateEntity('p1', { state: 'FLEEING', position: { x: 15, y: 400 }, stats: { ...exact20.stats, hp: 10 } });
    store.updateEntity('p2', { state: 'FLEEING', position: { x: 15, y: 420 }, stats: { ...lowMidArena.stats, hp: 10 } });
    engine.updateTick(0.05);
    const p1After = store.entities().find((e) => e.id === 'p1')!;
    const p2After = store.entities().find((e) => e.id === 'p2')!;
    expect([p1After.state, p2After.state].sort()).toEqual(['PATROLLING', 'WITHDRAWN']);

    const withdrawn = p1After.state === 'WITHDRAWN' ? p1After : p2After;
    const active = p1After.state === 'WITHDRAWN' ? p2After : p1After;
    const enemy = store.enemyEntities()[0];

    // WITHDRAWN immunity across SensorService, ProjectileManagerService (projectile + AoE), CollisionResolverService
    expect(sensorService.getEnemiesInRadar(withdrawn, [withdrawn, enemy], [])).toHaveLength(0);
    expect(sensorService.getEnemiesInRadar(enemy, [withdrawn, enemy], [])).toHaveLength(0);

    store.setProjectiles([
      {
        id: 'p-w',
        position: { ...withdrawn.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: enemy.id,
        sourceType: 'ENEMY',
        radius: 10
      }
    ]);
    const projRes = projectileManager.updateProjectiles([withdrawn], 0.016);
    expect(projRes[0].stats.hp).toBe(withdrawn.stats.hp);
    const aoeRes = projectileManager.executeAoEPulse(
      { ...enemy, position: { ...withdrawn.position } },
      150,
      [withdrawn]
    );
    expect(aoeRes[0].state).toBe('WITHDRAWN');
    const collidingPair = [withdrawn, { ...enemy, position: { ...withdrawn.position } }];
    const colRes = collisionResolver.resolvePhysicalCollisions(collidingPair, collidingPair);
    expect(colRes[0].stats.hp).toBe(withdrawn.stats.hp);

    // Clear Wave 1 via lethal player projectile and verify energy/shield regen during 1.5s beat + WITHDRAWN persistence into Wave 2
    store.updateEntity(active.id, {
      stats: { ...active.stats, energy: 10, maxEnergy: 100, energyRegen: 30, shields: 0, maxShields: 50, shieldRegenRate: 10, shieldEnergyCostPerRegen: 1 }
    });
    store.updateEntity(enemy.id, { stats: { ...enemy.stats, hp: 1, shields: 0, maxShields: 0, evasionRate: 0 } });
    store.setProjectiles([
      {
        id: 'kill-wave1',
        position: { ...enemy.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: active.id,
        sourceType: 'PLAYER',
        radius: 5
      }
    ]);
    engine.updateTick(0.1);
    expect(store.waveTransitionTimer()).toBeCloseTo(1.5, 5);

    engine.updateTick(0.5);
    const midBeatActive = store.entities().find((e) => e.id === active.id)!;
    expect(midBeatActive.stats.energy).toBeGreaterThan(10);
    expect(midBeatActive.stats.shields).toBeGreaterThan(0);

    engine.updateTick(1.1);
    expect(store.currentWave()).toBe(2);
    expect(store.wavesCleared()).toBe(1);
    expect(store.entities().find((e) => e.id === withdrawn.id)!.state).toBe('WITHDRAWN');

    // Kill last active drone in Wave 2 -> defeat with wavesCleared === 1
    const wave2Enemy = store.enemyEntities()[0];
    const latestActive = store.entities().find((e) => e.id === active.id)!;
    store.updateEntity(active.id, { stats: { ...latestActive.stats, hp: 1, shields: 0, maxShields: 0 } });
    store.setProjectiles([
      {
        id: 'kill-last',
        position: { ...latestActive.position },
        velocity: { x: 0, y: 0 },
        damage: 50,
        damageType: 'ENERGY',
        sourceId: wave2Enemy.id,
        sourceType: 'ENEMY',
        radius: 5
      }
    ]);
    engine.updateTick(0.05);
    expect(store.isFinished()).toBe(true);
    expect(store.success()).toBe(false);
    expect(store.wavesCleared()).toBe(1);
  });

  /**
   * WHY: The Arc Lash is only worth having if the engine resolves it after the EMP pulse. A pulse and
   * a lash on the same tick must stun the drone first, so the lash lands at 2x (Tier II: 2 * 1.25 * 2 =
   * 5 damage), and a
   * lone Warden must keep dealing hull damage on later lashes instead of becoming a punching bag.
   */
  it('should resolve a same-tick EMP pulse then Arc Lash at 2x, then keep lashing a nearby drone', () => {
    const drone = createDrone('p1', { position: { x: 400, y: 480 } });
    engine.initializeEncounter([drone], sampleMission, 0, [], [['EMP_WARDEN']]);

    const warden = store.enemyEntities()[0];
    store.updateEntity(warden.id, {
      position: { x: 400, y: 400 },
      rotation: Math.PI / 2,
      state: 'SHOOTING',
      targetId: 'p1',
      retaliationTimer: 4.0,
      arcLashTimer: 2.0,
      stats: { ...warden.stats, evasionRate: 0 }
    });

    engine.updateTick(0.016);
    const stunned = store.entities().find((e) => e.id === 'p1')!;
    expect(stunned.state).toBe('STUNNED');
    expect(stunned.stats.hp).toBe(95);
    expect(store.logs().some((line) => line.includes('Arc Lash hit') && line.includes('[STUNNED x2]'))).toBe(true);

    for (let tick = 0; tick < 100; tick++) {
      engine.updateTick(0.016);
    }
    expect(store.entities().find((e) => e.id === 'p1')!.stats.hp).toBeLessThan(95);
  });
});
