import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AVAILABLE_ACTIONS, AVAILABLE_TRIGGERS } from '../data/hardware-inventory.data';
import { BehaviorContext, CombatEntity } from '../models/combat-model';
import { GambitActionId, GambitTriggerId } from '../models/gambit-model';
import { resolveTopGambitActionId } from '../utils/combat-telemetry.utils';
import { CombatStore } from './combat-store';
import { RoutineService } from './routine.service';
import { SensorService } from './sensor.service';

describe('RoutineService (7 Solo Triggers & 7 Solo Actions)', () => {
  let service: RoutineService;
  let mockStore: { addLog: ReturnType<typeof vi.fn>; emitCombatEvent: ReturnType<typeof vi.fn> };

  const findTrigger = (id: GambitTriggerId) => AVAILABLE_TRIGGERS.find((t) => t.id === id)!;
  const findAction = (id: GambitActionId) => AVAILABLE_ACTIONS.find((a) => a.id === id)!;

  const createEntity = (overrides: Partial<CombatEntity> = {}): CombatEntity => ({
    id: 'p1',
    name: 'Player_01',
    type: 'PLAYER',
    position: { x: 100, y: 100 },
    z: 25,
    velocity: { x: 100, y: 0 },
    rotation: 0,
    radius: 12,
    color: '#06b6d4',
    state: 'PURSUING',
    gambits: [],
    gambitCooldowns: {},
    gambitEvalTimer: 0.5,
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
      armorValue: 2,
      armorType: 'UNARMORED',
      evasionRate: 0.05,
      stealthValue: 0,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 5,
      energyDrain: 5,
      speed: 100,
      maxSpeed: 230,
      acceleration: 230,
      weight: 80,
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0.05,
      critMultiplier: 1.5,
      sensorRange: 400,
      effectiveReactionTime: 0.2
    },
    ...overrides
  });

  const createContext = (
    target: CombatEntity | null,
    overrides: Partial<BehaviorContext> = {}
  ): BehaviorContext => ({
    entities: target ? [target] : [],
    obstacles: [],
    hazards: [],
    projectiles: [],
    pulses: [],
    combatEvents: [],
    eventSeq: 0,
    deltaTime: 0.1,
    timeElapsed: 1.0,
    overdriveStartSeconds: 60,
    isFinished: false,
    success: false,
    logs: [],
    isPaused: false,
    simulationSpeed: 1,
    currentWave: 1,
    totalWaves: 1,
    waveTransitionTimer: 0,
    wavesCleared: 0,
    nearbyEnemies: target ? [target] : [],
    currentTarget: target,
    ...overrides
  });

  beforeEach(() => {
    mockStore = { addLog: vi.fn(), emitCombatEvent: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        RoutineService,
        SensorService,
        { provide: CombatStore, useValue: mockStore }
      ]
    });
    service = TestBed.inject(RoutineService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * WHY: Verifies every Solo trigger matches core_mechanics.md Section 7.1 rules,
   * including <= 30% Hull Critical, zero-shield/stunned Enemy Vulnerable, and Flank dot product.
   */
  it('should accurately evaluate all 7 Solo MVP triggers', () => {
    const enemy = createEntity({
      id: 'e1',
      type: 'ENEMY',
      position: { x: 250, y: 100 },
      rotation: 0, // Facing +X, away from player at x=100
      retaliationTimer: 1.6
    });
    enemy.stats.shields = 50;
    enemy.stats.fireCooldownSeconds = 2.0;

    const player = createEntity({ position: { x: 100, y: 100 } });
    player.stats.hp = 30; // Exactly 30%

    const projectile = {
      id: 'proj-1',
      position: { x: 200, y: 100 },
      velocity: { x: -300, y: 0 }, // Flying toward player
      damage: 10,
      damageType: 'ENERGY' as const,
      sourceId: 'e1',
      radius: 3
    };

    const ctx = createContext(enemy, { entities: [player, enemy], projectiles: [projectile] });

    expect(service.evaluateTrigger('trig_target_acquired', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_self_hull_critical', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_incoming_fire', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_enemy_shielded', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_enemy_charging', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_flank_exposed', player, ctx)).toBe(true);
    expect(service.evaluateTrigger('trig_enemy_vulnerable', player, ctx)).toBe(false);

    enemy.stats.shields = 0;
    expect(service.evaluateTrigger('trig_enemy_vulnerable', player, ctx)).toBe(true);
  });

  /**
   * WHY: Gambits must pay energy ONCE on activation, respect commit duration and cooldown,
   * and fall back to lower-priority routines when energy is insufficient.
   */
  it('should deduct energy once on activation, commit for duration, enforce cooldown, and fall back when low energy', () => {
    const enemy = createEntity({ id: 'e1', type: 'ENEMY', position: { x: 300, y: 100 } });
    const player = createEntity({
      gambits: [
        {
          priority: 1,
          trigger: findTrigger('trig_target_acquired'),
          action: findAction('act_kinetic_ram') // 30 energy
        },
        {
          priority: 2,
          trigger: findTrigger('trig_target_acquired'),
          action: findAction('act_evasive_orbit') // 8 energy fallback
        }
      ]
    });
    player.stats.energy = 35;

    const ctx = createContext(enemy);
    const firstTick = service.executeGambitTick(player, ctx);

    expect(firstTick.desiredVelocity).not.toBeNull();
    expect(firstTick.entity.stats.energy).toBe(5); // Paid 30 once
    expect(firstTick.entity.activeGambit?.actionId).toBe('act_kinetic_ram');
    expect(firstTick.entity.gambitCooldowns?.['act_kinetic_ram']).toBe(4.0);

    // Second tick continues commit without deducting energy again
    const secondTick = service.executeGambitTick(firstTick.entity, ctx);
    expect(secondTick.entity.stats.energy).toBe(5);

    // After commit clears while on cooldown or low energy, slot 2 fallback triggers
    const postCooldownLowEnergy = createEntity({
      ...firstTick.entity,
      activeGambit: null,
      gambitCooldowns: {},
      gambitEvalTimer: 0.5,
      stats: { ...firstTick.entity.stats, energy: 10 }
    });
    const fallbackTick = service.executeGambitTick(postCooldownLowEnergy, ctx);
    expect(fallbackTick.entity.activeGambit?.actionId).toBe('act_evasive_orbit');
    expect(fallbackTick.entity.evasionBonus).toBe(0.25);
  });

  /**
   * WHY: Processor reaction time gates Gambit evaluation cadence so higher-tier processors
   * react noticeably faster in combat than legacy Abacus chips.
   */
  it('should gate fresh Gambit evaluation behind effectiveReactionTime', () => {
    const enemy = createEntity({ id: 'e1', type: 'ENEMY', position: { x: 250, y: 100 } });
    const player = createEntity({
      gambitEvalTimer: 0.0,
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_hit_and_run') }
      ]
    });
    player.stats.effectiveReactionTime = 0.5;

    const early = service.executeGambitTick(player, createContext(enemy, { deltaTime: 0.1 }));
    expect(early.desiredVelocity).toBeNull();
    expect(early.entity.activeGambit).toBeNull();

    const ready = service.executeGambitTick(early.entity, createContext(enemy, { deltaTime: 0.45 }));
    expect(ready.desiredVelocity).not.toBeNull();
    expect(ready.entity.activeGambit?.actionId).toBe('act_hit_and_run');
  });

  /**
   * WHY: All 7 Solo Gambit actions must produce valid finite steering vectors (or Shield Flare
   * immunity) without producing NaN coordinates even with obstacles or zero targets.
   */
  it('should execute all 7 Solo actions cleanly without NaN steering', () => {
    const enemy = createEntity({
      id: 'e1',
      type: 'ENEMY',
      position: { x: 400, y: 400 },
      velocity: { x: 50, y: -30 }
    });
    const obstacle = { id: 'wall', x: 200, y: 200, width: 80, height: 80, zHeight: 50 };
    const ctx = createContext(enemy, { obstacles: [obstacle] });

    const actions: GambitActionId[] = [
      'act_hit_and_run',
      'act_kinetic_ram',
      'act_flank_maneuver',
      'act_take_cover',
      'act_evasive_orbit',
      'act_intercept_target',
      'act_shield_flare'
    ];

    for (const actionId of actions) {
      const player = createEntity({
        gambits: [
          { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction(actionId) }
        ]
      });
      const result = service.executeGambitTick(player, ctx);
      expect(result.entity.activeGambit?.actionId).toBe(actionId);
      if (actionId === 'act_shield_flare') {
        expect(result.entity.damageImmunityTimer).toBe(1.5);
        expect(result.desiredVelocity).toBeNull();
      } else {
        expect(result.desiredVelocity).not.toBeNull();
        expect(Number.isNaN(result.desiredVelocity!.x)).toBe(false);
        expect(Number.isNaN(result.desiredVelocity!.y)).toBe(false);
      }
    }
  });

  /**
   * WHY: core_mechanics.md Sec 7.1 requires trig_ally_critical to fire strictly below 30% HP
   * on active (alive, non-WITHDRAWN) allies only, and Sec 7.2 requires act_focus_master_target
   * to skip on SOLO/MASTER drones so lower-priority Gambits still execute.
   */
  it('should enforce trig_ally_critical < 0.30 active-ally check and skip act_focus_master_target on SOLO', () => {
    const self = createEntity({ id: 'shuriken-01', squadRole: 'SOLO' });
    const allyAt30 = createEntity({ id: 'shuriken-02', stats: { ...self.stats, hp: 30, maxHp: 100 } });
    const deadAlly = createEntity({ id: 'shuriken-03', stats: { ...self.stats, hp: 0, maxHp: 100 } });
    const withdrawnAlly = createEntity({
      id: 'shuriken-04',
      state: 'WITHDRAWN',
      stats: { ...self.stats, hp: 15, maxHp: 100 }
    });
    const criticalAlly = createEntity({ id: 'shuriken-05', stats: { ...self.stats, hp: 29, maxHp: 100 } });

    expect(
      service.evaluateTrigger('trig_ally_critical', self, createContext(null, { entities: [self, allyAt30] }))
    ).toBe(false);
    expect(
      service.evaluateTrigger('trig_ally_critical', self, createContext(null, { entities: [self, deadAlly] }))
    ).toBe(false);
    expect(
      service.evaluateTrigger('trig_ally_critical', self, createContext(null, { entities: [self, withdrawnAlly] }))
    ).toBe(false);
    expect(
      service.evaluateTrigger('trig_ally_critical', self, createContext(null, { entities: [self, criticalAlly] }))
    ).toBe(true);

    const enemy = createEntity({ id: 'enemy-1', type: 'ENEMY', position: { x: 250, y: 100 } });
    const soloWithFocus = createEntity({
      id: 'shuriken-01',
      squadRole: 'SOLO',
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_focus_master_target') },
        { priority: 2, trigger: findTrigger('trig_target_acquired'), action: findAction('act_hit_and_run') }
      ]
    });
    const tick = service.executeGambitTick(
      soloWithFocus,
      createContext(enemy, { entities: [soloWithFocus, enemy] })
    );
    expect(tick.entity.activeGambit?.actionId).toBe('act_hit_and_run');
    expect(tick.desiredVelocity).not.toBeNull();
  });

  /**
   * WHY: act_focus_master_target must roll against master.iffAccuracy, steer toward master's target
   * on pass, hold velocity for 0.5s glitch on fail, and suspend all Gambits during Chaos Mode.
   */
  it('should execute act_focus_master_target with iffAccuracy roll, 0.5s glitch fallback, and Chaos suspension', () => {
    const nearEnemy = createEntity({ id: 'enemy-near', type: 'ENEMY', position: { x: 200, y: 100 } });
    const masterTarget = createEntity({ id: 'enemy-far', type: 'ENEMY', position: { x: 500, y: 100 } });
    const master = createEntity({
      id: 'master-1',
      squadRole: 'MASTER',
      iffAccuracy: 70,
      targetId: 'enemy-far'
    });
    const slave = createEntity({
      id: 'slave-1',
      squadRole: 'SLAVE',
      masterId: 'master-1',
      velocity: { x: 40, y: 20 },
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_focus_master_target') }
      ]
    });

    // Pass roll (0.50 * 100 = 50 <= 70) -> locks onto Master target
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const passTick = service.executeGambitTick(
      slave,
      createContext(nearEnemy, { entities: [master, slave, nearEnemy, masterTarget] })
    );
    expect(passTick.entity.activeGambit?.actionId).toBe('act_focus_master_target');
    expect(passTick.entity.targetId).toBe('enemy-far');
    expect(passTick.entity.iffGlitchTimer).toBe(0);
    expect(passTick.desiredVelocity!.x).toBeGreaterThan(0);

    // Fail roll (0.90 * 100 = 90 > 70) -> 0.5s glitch, holds velocity, sets nearest fallback
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const failTick = service.executeGambitTick(
      slave,
      createContext(nearEnemy, { entities: [master, slave, nearEnemy, masterTarget] })
    );
    expect(failTick.entity.iffGlitchTimer).toBe(0.5);
    expect(failTick.entity.targetId).toBe('enemy-near');
    expect(failTick.desiredVelocity).toEqual({ x: 40, y: 20 });

    // Chaos Mode suspends Gambits completely
    const chaosSlave = createEntity({ ...slave, chaosTimer: 4.5 });
    const chaosTick = service.executeGambitTick(
      chaosSlave,
      createContext(nearEnemy, { entities: [master, chaosSlave, nearEnemy, masterTarget] })
    );
    expect(chaosTick.entity.activeGambit).toBeNull();
    expect(chaosTick.desiredVelocity).toBeNull();
  });

  /**
   * WHY: trig_ally_critical must ignore self and low-HP enemies; act_focus_master_target must skip
   * on MASTER or when Master lacks a living target; Guardian 95% / Feral 70% IFF boundaries and
   * multi-tick iffGlitchTimer expiry must steer to the nearest living enemy.
   */
  it('should enforce trig_ally_critical self/enemy exclusion, Focus Fire skips, IFF boundaries, and glitch expiry', () => {
    const selfCritical = createEntity({
      id: 'shuriken-01',
      squadRole: 'SOLO',
      stats: { ...createEntity().stats, hp: 10, maxHp: 100 }
    });
    const enemyCritical = createEntity({
      id: 'enemy-low',
      type: 'ENEMY',
      position: { x: 200, y: 100 },
      stats: { ...createEntity().stats, hp: 10, maxHp: 100 }
    });
    expect(
      service.evaluateTrigger('trig_ally_critical', selfCritical, createContext(enemyCritical, { entities: [selfCritical, enemyCritical] }))
    ).toBe(false);

    // act_focus_master_target skip cases: MASTER, SLAVE with no Master target, dead Master target, WITHDRAWN Master
    const nearEnemy = createEntity({ id: 'enemy-near', type: 'ENEMY', position: { x: 250, y: 100 } });
    const deadEnemy = createEntity({
      id: 'enemy-dead',
      type: 'ENEMY',
      position: { x: 180, y: 100 },
      stats: { ...createEntity().stats, hp: 0, maxHp: 100 }
    });
    const fallbackGambits = [
      { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_focus_master_target') },
      { priority: 2, trigger: findTrigger('trig_target_acquired'), action: findAction('act_hit_and_run') }
    ];
    const masterSelf = createEntity({
      id: 'master-1',
      squadRole: 'MASTER',
      iffAccuracy: 95,
      targetId: 'enemy-near',
      gambits: fallbackGambits
    });
    expect(
      service.executeGambitTick(masterSelf, createContext(nearEnemy, { entities: [masterSelf, nearEnemy] }))
        .entity.activeGambit?.actionId
    ).toBe('act_hit_and_run');

    const slave = createEntity({
      id: 'slave-1',
      squadRole: 'SLAVE',
      masterId: 'master-1',
      velocity: { x: 30, y: 10 },
      gambits: fallbackGambits
    });
    for (const badMaster of [
      { ...masterSelf, targetId: undefined },
      { ...masterSelf, targetId: 'enemy-dead' },
      { ...masterSelf, state: 'WITHDRAWN' as const }
    ]) {
      const res = service.executeGambitTick(
        slave,
        createContext(nearEnemy, { entities: [badMaster, slave, nearEnemy, deadEnemy] })
      );
      expect(res.entity.activeGambit?.actionId).toBe('act_hit_and_run');
    }

    // Exact boundary rolls: Feral 70% (0.70 pass, 0.71 fail) & Guardian 95% (0.95 pass, 0.96 fail)
    const farEnemy = createEntity({ id: 'enemy-far', type: 'ENEMY', position: { x: 500, y: 100 } });
    const feralMaster = { ...masterSelf, iffAccuracy: 70, targetId: 'enemy-far' };
    const guardianMaster = { ...masterSelf, iffAccuracy: 95, targetId: 'enemy-far' };

    vi.spyOn(Math, 'random').mockReturnValue(0.70);
    expect(
      service.executeGambitTick(slave, createContext(nearEnemy, { entities: [feralMaster, slave, nearEnemy, farEnemy] }))
        .entity.iffGlitchTimer
    ).toBe(0);

    vi.spyOn(Math, 'random').mockReturnValue(0.71);
    expect(
      service.executeGambitTick(slave, createContext(nearEnemy, { entities: [feralMaster, slave, nearEnemy, farEnemy] }))
        .entity.iffGlitchTimer
    ).toBe(0.5);

    vi.spyOn(Math, 'random').mockReturnValue(0.95);
    expect(
      service.executeGambitTick(slave, createContext(nearEnemy, { entities: [guardianMaster, slave, nearEnemy, farEnemy] }))
        .entity.iffGlitchTimer
    ).toBe(0);

    vi.spyOn(Math, 'random').mockReturnValue(0.96);
    const glitchStart = service.executeGambitTick(
      slave,
      createContext(nearEnemy, { entities: [guardianMaster, slave, deadEnemy, nearEnemy, farEnemy] })
    );
    expect(glitchStart.entity.iffGlitchTimer).toBe(0.5);
    // Nearest living enemy selected even when deadEnemy is closer
    expect(glitchStart.entity.targetId).toBe('enemy-near');
    expect(glitchStart.desiredVelocity).toEqual({ x: 30, y: 10 });

    // While iffGlitchTimer > 0 on subsequent ticks, velocity remains held; once 0, steers toward fallback
    const midGlitch = service.executeGambitTick(
      { ...glitchStart.entity, iffGlitchTimer: 0.25 },
      createContext(nearEnemy, { entities: [guardianMaster, glitchStart.entity, nearEnemy, farEnemy] })
    );
    expect(midGlitch.desiredVelocity).toEqual({ x: 30, y: 10 });

    const postGlitch = service.executeGambitTick(
      { ...glitchStart.entity, iffGlitchTimer: 0 },
      createContext(nearEnemy, { entities: [guardianMaster, glitchStart.entity, nearEnemy, farEnemy] })
    );
    expect(postGlitch.desiredVelocity!.x).toBeGreaterThan(0);
    expect(Math.hypot(postGlitch.desiredVelocity!.x, postGlitch.desiredVelocity!.y)).toBeCloseTo(
      slave.stats.maxSpeed * 1.15,
      1
    );
  });

  /**
   * WHY: core_mechanics.md Sec 7.2 specifies that act_take_cover holds position
   * (desiredVelocity = {0, 0}) once within COVER_ARRIVAL_RADIUS = 12 to prevent overshoot oscillation.
   */
  it('should hold position during act_take_cover once within COVER_ARRIVAL_RADIUS', () => {
    const obstacle = { id: 'obs-cover', x: 300, y: 300, width: 80, height: 80, zHeight: 50 };
    const enemy = createEntity({ id: 'enemy-1', type: 'ENEMY', position: { x: 500, y: 340 } });
    // Safe cover corner behind obstacle's top-left corner: (300, 300) pushed outward by (radius 12 + 22 = 34)
    // along normalize((-40, -40)) => approx (276, 276)
    const playerAtCover = createEntity({
      id: 'player-cover',
      position: { x: 276, y: 276 },
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_take_cover') }
      ]
    });

    const tick = service.executeGambitTick(
      playerAtCover,
      createContext(enemy, { obstacles: [obstacle], entities: [playerAtCover, enemy] })
    );
    expect(tick.entity.activeGambit?.actionId).toBe('act_take_cover');
    expect(tick.desiredVelocity).toEqual({ x: 0, y: 0 });
  });

  /**
   * WHY: Offensive pursuit Gambits must defer without burning energy or cooldown while ORBITING,
   * yield cleanly after a strike enters ORBITING, and respect MIN_STRIKE_SPEED + strikeCooldown.
   */
  it('defers offensive Gambits during ORBITING without wasting energy/cooldown and enforces strike gates', () => {
    const enemy = createEntity({ id: 'enemy-1', type: 'ENEMY', position: { x: 400, y: 400 }, rotation: Math.PI / 2 });

    // 1. Triggering act_kinetic_ram mid-ORBITING must skip without deducting 30 EU or setting 4.0s CD
    const orbitingDrone = createEntity({
      id: 'player-orbit',
      position: { x: 350, y: 400 },
      state: 'ORBITING',
      stateTimer: 0.2,
      gambitEvalTimer: 1.0,
      stats: { ...createEntity().stats, energy: 100 },
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_kinetic_ram') }
      ]
    });
    const deferred = service.executeGambitTick(
      orbitingDrone,
      createContext(enemy, { entities: [orbitingDrone, enemy] })
    );
    expect(deferred.entity.stats.energy).toBe(100);
    expect(deferred.entity.gambitCooldowns?.['act_kinetic_ram'] ?? 0).toBe(0);
    expect(deferred.entity.activeGambit ?? null).toBeNull();
    expect(deferred.desiredVelocity).toBeNull();

    // 2. Active act_intercept_target must yield to ORBITING after a hit instead of frame-stacking STRIKING
    const committedIntercept = createEntity({
      id: 'player-intercept',
      position: { x: 380, y: 400 },
      velocity: { x: 340, y: 0 },
      state: 'ORBITING',
      activeGambit: { actionId: 'act_intercept_target', remainingDuration: 1.0 },
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_intercept_target') }
      ]
    });
    const yielded = service.executeGambitTick(
      committedIntercept,
      createContext(enemy, { entities: [committedIntercept, enemy] })
    );
    expect(yielded.entity.activeGambit).toBeNull();
    expect(yielded.desiredVelocity).toBeNull();

    // 3. act_flank_maneuver at speed=0 must stay PURSUING (respecting MIN_STRIKE_SPEED)
    const stationaryFlanker = createEntity({
      id: 'player-flank',
      position: { x: 400, y: 300 }, // exact flank point 100u behind enemy facing +Y
      velocity: { x: 0, y: 0 },
      state: 'PURSUING',
      gambitEvalTimer: 1.0,
      gambits: [
        { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_flank_maneuver') }
      ]
    });
    const flankTick = service.executeGambitTick(
      stationaryFlanker,
      createContext(enemy, { entities: [stationaryFlanker, enemy] })
    );
    expect(flankTick.entity.state).toBe('PURSUING');
  });

  /**
   * WHY: Milestone 2.7 tracks gambitsTriggered and per-action gambitCounts strictly on fresh
   * activations (not on continuation ticks or deferred ORBITING slots) for top-gambit reporting.
   */
  it('should increment gambitsTriggered and gambitCounts only on activation and break ties by priority', () => {
    const enemy = createEntity({ id: 'e1', type: 'ENEMY', position: { x: 350, y: 100 } });
    const gambits = [
      { priority: 1, trigger: findTrigger('trig_target_acquired'), action: findAction('act_hit_and_run') },
      { priority: 2, trigger: findTrigger('trig_enemy_vulnerable'), action: findAction('act_kinetic_ram') }
    ];
    const drone = createEntity({
      id: 'p1',
      gambitEvalTimer: 1.0,
      gambits
    });

    const firstActivation = service.executeGambitTick(
      drone,
      createContext(enemy, { entities: [drone, enemy] })
    );
    expect(firstActivation.entity.telemetry?.gambitsTriggered).toBe(1);
    expect(firstActivation.entity.telemetry?.gambitCounts).toEqual({ act_hit_and_run: 1 });

    // Continuation tick while committed must not double-count
    const continuation = service.executeGambitTick(
      firstActivation.entity,
      createContext(enemy, { entities: [firstActivation.entity, enemy] })
    );
    expect(continuation.entity.telemetry?.gambitsTriggered).toBe(1);
    expect(continuation.entity.telemetry?.gambitCounts).toEqual({ act_hit_and_run: 1 });

    // Tie-breaking selects priority 1 over priority 2 when counts are equal
    expect(
      resolveTopGambitActionId({ act_kinetic_ram: 3, act_hit_and_run: 3 }, gambits)
    ).toBe('act_hit_and_run');
    expect(
      resolveTopGambitActionId({ act_kinetic_ram: 4, act_hit_and_run: 3 }, gambits)
    ).toBe('act_kinetic_ram');
  });
});
