import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';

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
    store.updateEntity(wave1Enemy.id, { stats: { ...wave1Enemy.stats, hp: 1, maxShields: 0, shields: 0 } });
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
      store.updateEntity(enemy.id, { stats: { ...enemy.stats, hp: 1, maxShields: 0, shields: 0 } });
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
});
