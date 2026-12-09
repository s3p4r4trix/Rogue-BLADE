import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AVAILABLE_ACTIONS, AVAILABLE_TRIGGERS } from '../data/hardware-inventory.data';
import { CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { BaseAIService } from './base-ai.service';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { RoutineService } from './routine.service';
import { SensorService } from './sensor.service';
import { SteeringService } from './steering.service';

describe('CombatEngineService Integration', () => {
  let service: CombatEngineService;
  let mockStore: any;
  let mockSensorService: any;
  let mockRoutineService: any;
  let mockBaseAIService: any;
  let mockSteeringService: any;

  const createMockEntity = (
    id: string,
    type: 'PLAYER' | 'ENEMY',
    x: number,
    y: number
  ): CombatEntity => ({
    id,
    name: `${type}-${id}`,
    type,
    position: { x, y },
    z: 0,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    radius: 20,
    color: 'blue',
    state: 'PATROLLING',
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
      shieldRegenRate: 0,
      shieldEnergyCostPerRegen: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 5,
      speed: 0,
      maxSpeed: 300,
      acceleration: 200,
      weight: 100,
      baseDamage: 10,
      damageType: 'KINETIC',
      critChance: 0,
      critMultiplier: 1.5
    }
  });

  beforeEach(() => {
    mockStore = {
      isPaused: vi.fn(() => false),
      simulationSpeed: vi.fn(() => 1 as const),
      currentWave: vi.fn(() => 1),
      totalWaves: vi.fn(() => 1),
      waveTransitionTimer: vi.fn(() => 0),
      wavesCleared: vi.fn(() => 0),
      entities: vi.fn(() => []),
      obstacles: vi.fn(() => []),
      projectiles: vi.fn(() => []),
      pulses: vi.fn(() => []),
      timeElapsed: vi.fn(() => 0),
      overdriveStartSeconds: vi.fn(() => 60),
      overdriveStep: vi.fn(() => 0),
      isOverdriveActive: vi.fn(() => false),
      overdriveDamageMult: vi.fn(() => 1),
      isFinished: vi.fn(() => false),
      success: vi.fn(() => false),
      logs: vi.fn(() => []),
      setDeltaTime: vi.fn(),
      setOverdriveStartSeconds: vi.fn(),
      setEntities: vi.fn(),
      setObstacles: vi.fn(),
      setHazards: vi.fn(),
      hazards: vi.fn(() => []),
      setProjectiles: vi.fn(),
      setPulses: vi.fn(),
      combatEvents: vi.fn(() => []),
      eventSeq: vi.fn(() => 0),
      emitCombatEvent: vi.fn(),
      setWaveState: vi.fn(),
      setFinished: vi.fn(),
      reset: vi.fn(),
      addLog: vi.fn(),
      addPulse: vi.fn()
    };

    mockSensorService = {
      getEnemiesInRadar: vi.fn(() => [])
    };

    mockRoutineService = {
      executeGambitTick: vi.fn((entity: CombatEntity) => ({ entity, desiredVelocity: null }))
    };

    mockBaseAIService = {
      calculateDefaultBehavior: vi.fn((entity: CombatEntity) => ({
        entity,
        desiredVelocity: { x: 0, y: 0 }
      }))
    };

    mockSteeringService = {
      calculateFinalVelocity: vi.fn((_entity: CombatEntity, desired: any) => desired)
    };

    TestBed.configureTestingModule({
      providers: [
        CombatEngineService,
        { provide: CombatStore, useValue: mockStore },
        { provide: SensorService, useValue: mockSensorService },
        { provide: RoutineService, useValue: mockRoutineService },
        { provide: BaseAIService, useValue: mockBaseAIService },
        { provide: SteeringService, useValue: mockSteeringService }
      ]
    });

    service = TestBed.inject(CombatEngineService);
  });

  /**
   * WHY: Circle-vs-circle overlap separation prevents entities from stacking indefinitely.
   */
  it('should resolve Circle-vs-Circle collision between 1v1 entities', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    mockStore.entities.mockReturnValue([player, enemy]);

    service.updateTick(0.16);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find((e) => e.id === 'p1')!;
    const updatedEnemy = updated.find((e) => e.id === 'e1')!;

    expect(updatedPlayer.position.x).toBeLessThan(100);
    expect(updatedEnemy.position.x).toBeGreaterThan(110);
    expect(Math.abs(updatedEnemy.position.x - updatedPlayer.position.x)).toBeCloseTo(40);
  });

  /**
   * WHY: Perfect coordinate overlap must not divide by zero and output NaN positions.
   */
  it('should handle perfect overlap without NaN coordinates', () => {
    const e1 = createMockEntity('e1', 'PLAYER', 100, 100);
    const e2 = createMockEntity('e2', 'PLAYER', 100, 100);
    mockStore.entities.mockReturnValue([e1, e2]);

    service.updateTick(0.16);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(Number.isNaN(updated[0].position.x)).toBe(false);
    expect(updated[0].position).not.toEqual({ x: 100, y: 100 });
  });

  /**
   * WHY: Acceleration scales strictly with (1 - weight / 1000) per core_mechanics.md Section 4.1.
   */
  it('should scale acceleration using weight / 1000 divisor', () => {
    const lightEntity = createMockEntity('light', 'ENEMY', 100, 100);
    lightEntity.stats.weight = 100; // 0.90 mult
    lightEntity.stats.acceleration = 100;
    const heavyEntity = createMockEntity('heavy', 'ENEMY', 200, 200);
    heavyEntity.stats.weight = 500; // 0.50 mult
    heavyEntity.stats.acceleration = 100;

    mockStore.entities.mockReturnValue([lightEntity, heavyEntity]);
    mockBaseAIService.calculateDefaultBehavior.mockImplementation((entity: CombatEntity) => ({
      entity,
      desiredVelocity: { x: 300, y: 0 }
    }));

    service.updateTick(1.0);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(updated.find((e) => e.id === 'light')!.velocity.x).toBeCloseTo(90);
    expect(updated.find((e) => e.id === 'heavy')!.velocity.x).toBeCloseTo(50);
  });

  /**
   * WHY: Glancing blows must respect shield absorption before damaging hull and force ORBITING.
   */
  it('should apply glancing blow to shields before hull and transition to ORBITING', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.velocity = { x: 50, y: 0 };
    player.stats.baseDamage = 20;
    enemy.stats.armorValue = 5;
    enemy.stats.shields = 5; // KINETIC vs ENERGY_SHIELD is 0.5x => 10 shield dmg absorbs 5 (50% overflow => 10 gross => 10-5=5 hull)

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(updated.find((e) => e.id === 'e1')!.stats.shields).toBe(0);
    expect(updated.find((e) => e.id === 'e1')!.stats.hp).toBe(95);
    expect(updated.find((e) => e.id === 'p1')!.state).toBe('ORBITING');
    vi.restoreAllMocks();
  });

  /**
   * WHY: Kinetic momentum must read pre-impulse velocity from originalEntities rather than
   * post-separation impulse velocities added by resolvePhysicalCollisions.
   */
  it('should compute kinetic momentum from pre-impulse frame velocity', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.state = 'STRIKING';
    player.targetId = 'e1';
    player.velocity = { x: 200, y: 0 };
    player.stats.weight = 100; // 1 + (200 * 100)/10000 = 3.0x
    player.stats.baseDamage = 20;
    player.stats.damageType = 'KINETIC';
    enemy.stats.armorType = 'HEAVY_ARMOR'; // 1.5x
    enemy.stats.armorValue = 10;

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    // Expected damage: round(20 * 3.0 * 1.5 - 10) = 80 => HP = 20
    expect(updated.find((e) => e.id === 'e1')!.stats.hp).toBe(20);
    vi.restoreAllMocks();
  });

  /**
   * WHY: EMP pulses must return immutable entities and neutralize shields before applying STUNNED,
   * while STUNNED must last exact 1.5s without double-incrementing stateTimer.
   */
  it('should strip shields, stun immutably, and avoid STUNNED stateTimer double-increment', () => {
    const source = createMockEntity('source', 'ENEMY', 100, 100);
    source.pulseTriggered = true;
    const target = createMockEntity('target', 'PLAYER', 150, 100);
    target.stats.shields = 1;

    mockStore.entities.mockReturnValue([source, target]);
    service.updateTick(0.1);

    const afterStrip: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(target.stats.shields).toBe(1); // Input unmutated
    const strippedTarget = afterStrip.find((e) => e.id === 'target')!;
    expect(strippedTarget.stats.shields).toBe(0);

    // Second pulse triggers STUNNED
    mockStore.setEntities.mockClear();
    mockStore.entities.mockReturnValue([{ ...source, pulseTriggered: true }, strippedTarget]);
    service.updateTick(0.1);

    const afterStun: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const stunnedTarget = afterStun.find((e) => e.id === 'target')!;
    expect(stunnedTarget.state).toBe('STUNNED');
    expect(stunnedTarget.stateTimer).toBe(0);

    // Verify STUNNED stateTimer advances at 1x speed (not 2x) when BaseAI handles it
    mockStore.setEntities.mockClear();
    mockStore.entities.mockReturnValue([stunnedTarget]);
    mockBaseAIService.calculateDefaultBehavior.mockImplementation((entity: CombatEntity) => ({
      entity: { ...entity, stateTimer: entity.stateTimer + 0.5 },
      desiredVelocity: { x: 0, y: 0 }
    }));
    service.updateTick(0.5);
    const afterWait: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(afterWait[0].stateTimer).toBeCloseTo(0.5);
  });

  /**
   * WHY: Shield regeneration must recover shields when energy allows, and REBOOTING drones
   * must have zero evasion and take 1.5x damage from incoming projectiles.
   */
  it('should regenerate shields using energy and force 0 evasion during REBOOTING', () => {
    const shielded = createMockEntity('p1', 'PLAYER', 300, 300);
    shielded.stats.shields = 10;
    shielded.stats.maxShields = 50;
    shielded.stats.shieldRegenRate = 10;
    shielded.stats.shieldEnergyCostPerRegen = 2;
    shielded.stats.energy = 100;
    shielded.stats.energyRegen = 0;

    const rebooting = createMockEntity('p2', 'PLAYER', 100, 100);
    rebooting.state = 'REBOOTING';
    rebooting.stats.evasionRate = 0.75; // Must be ignored while REBOOTING

    const projectile = {
      id: 'proj1',
      position: { x: 100, y: 100 },
      velocity: { x: 0, y: 0 },
      damage: 20,
      damageType: 'ENERGY' as const,
      sourceId: 'enemy-1',
      radius: 5
    };

    mockStore.entities.mockReturnValue([shielded, rebooting]);
    mockStore.projectiles.mockReturnValue([projectile]);
    vi.spyOn(Math, 'random').mockReturnValue(0.01); // Would evade if evasion were non-zero

    service.updateTick(0.5);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedShielded = updated.find((e) => e.id === 'p1')!;
    const updatedRebooting = updated.find((e) => e.id === 'p2')!;

    expect(updatedShielded.stats.shields).toBeCloseTo(15); // +5 shields
    expect(updatedShielded.stats.energy).toBeCloseTo(90); // -10 energy
    expect(updatedRebooting.stats.hp).toBe(70); // 20 * 1.5 = 30 damage despite roll 0.01
    vi.restoreAllMocks();
  });

  /**
   * WHY: Gambits must drive CombatEngineService steering directly instead of crashing on
   * Action objects or ignoring RoutineService.
   */
  it('should route Gambit velocity overrides from RoutineService into SteeringService', () => {
    const player = createMockEntity('p1', 'PLAYER', 200, 200);
    player.gambits = [
      {
        priority: 1,
        trigger: AVAILABLE_TRIGGERS[0],
        action: AVAILABLE_ACTIONS[0]
      }
    ];
    mockStore.entities.mockReturnValue([player]);
    mockRoutineService.executeGambitTick.mockImplementation((entity: CombatEntity) => ({
      entity: { ...entity, state: 'PURSUING', activeGambit: { actionId: 'act_hit_and_run', remainingDuration: 1.4 } },
      desiredVelocity: { x: 250, y: 0 }
    }));

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(mockBaseAIService.calculateDefaultBehavior).not.toHaveBeenCalled();
    expect(updated[0].velocity.x).toBeGreaterThan(0);
    expect(updated[0].activeGambit?.actionId).toBe('act_hit_and_run');
  });

  /**
   * WHY: Empty entity arrays, invalid targetIds, and stuck escape timers must stay safe.
   */
  it('should handle empty arrays, invalid targets, and stuck escape overrides cleanly', () => {
    mockStore.entities.mockReturnValue([]);
    expect(() => service.updateTick(0.16)).not.toThrow();

    const stuckPlayer = createMockEntity('p1', 'PLAYER', 100, 100);
    stuckPlayer.stats.maxSpeed = 200;
    stuckPlayer.velocity = { x: 10, y: 0 };
    stuckPlayer.stuckTimer = 0.45;
    stuckPlayer.targetId = 'missing-id';
    mockStore.entities.mockReturnValue([stuckPlayer]);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[1][0];
    expect(updated[0].escapeTimer).toBe(0.5);
    expect(updated[0].escapeDirection).toBeDefined();
  });

  /**
   * WHY: Projectile hits during REBOOTING must not reset stateTimer, otherwise continuous
   * hostile fire traps the drone in REBOOTING indefinitely instead of completing the 3s reboot.
   */
  it('should preserve REBOOTING stateTimer when struck by an enemy projectile', () => {
    const rebootingPlayer = createMockEntity('p1', 'PLAYER', 200, 200);
    rebootingPlayer.state = 'REBOOTING';
    rebootingPlayer.stateTimer = 2.0;
    rebootingPlayer.stats.energy = 0;

    const enemy = createMockEntity('e1', 'ENEMY', 400, 200);
    mockStore.entities.mockReturnValue([rebootingPlayer, enemy]);
    mockStore.projectiles.mockReturnValue([
      {
        id: 'proj-1',
        sourceId: 'e1',
        position: { x: 200, y: 200 },
        velocity: { x: -300, y: 0 },
        damage: 10,
        damageType: 'ENERGY',
        color: '#ff0055',
        radius: 3
      }
    ]);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find((e) => e.id === 'p1')!;
    expect(updatedPlayer.state).toBe('REBOOTING');
    expect(updatedPlayer.stateTimer).toBeCloseTo(2.1, 2);
  });

  /**
   * WHY: Milestone 2.7 Observe & Learn tracks per-drone damageDealt (shields + hull),
   * final-blow kills, damageTaken, hitsEvaded, and single-count emergencyReboots across ticks.
   */
  it('should accumulate damageDealt, kills, damageTaken, hitsEvaded, and emergencyReboots per drone', () => {
    const rebooter = createMockEntity('p1', 'PLAYER', 200, 200);
    rebooter.stats.energy = 0; // Triggers Emergency Reboot once

    const dodger = createMockEntity('p2', 'PLAYER', 300, 300);
    dodger.stats.evasionRate = 0.75;
    dodger.stats.shields = 20;
    dodger.stats.maxShields = 20;

    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    enemy.stats.hp = 15;
    enemy.stats.shields = 5;

    mockStore.entities.mockReturnValue([rebooter, dodger, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);
    mockStore.projectiles.mockReturnValue([
      {
        id: 'proj-evade',
        sourceId: 'e1',
        sourceType: 'ENEMY',
        position: { x: 300, y: 300 },
        velocity: { x: 0, y: 0 },
        damage: 25,
        damageType: 'ENERGY',
        radius: 5
      }
    ]);
    // Ensure dodge succeeds (<= 0.75)
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);

    service.updateTick(0.1);

    const tick1Entities: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedRebooter = tick1Entities.find((e) => e.id === 'p1')!;
    const updatedDodger = tick1Entities.find((e) => e.id === 'p2')!;

    // Rebooter entered REBOOTING once on tick 1
    expect(updatedRebooter.state).toBe('REBOOTING');
    expect(updatedRebooter.telemetry?.emergencyReboots).toBe(1);
    // Dodger evaded the incoming projectile
    expect(updatedDodger.telemetry?.hitsEvaded).toBe(1);
    expect(updatedDodger.telemetry?.damageTaken).toBe(0);

    // Next tick while still REBOOTING must not increment emergencyReboots again, and an active
    // striker killing the enemy records damageDealt (shield + hull) and 1 final-blow kill.
    const striker = createMockEntity('p3', 'PLAYER', 100, 100);
    striker.state = 'STRIKING';
    striker.targetId = 'e1';
    striker.velocity = { x: 150, y: 0 };
    striker.stats.baseDamage = 30;
    striker.stats.damageType = 'ENERGY';

    const hitTarget = createMockEntity('p4', 'PLAYER', 400, 400);
    hitTarget.stats.shields = 10;
    hitTarget.stats.maxShields = 10;
    hitTarget.stats.evasionRate = 0;

    mockStore.setEntities.mockClear();
    mockStore.entities.mockReturnValue([updatedRebooter, striker, hitTarget, enemy]);
    mockStore.projectiles.mockReturnValue([
      {
        id: 'proj-hit',
        sourceId: 'e1',
        sourceType: 'ENEMY',
        position: { x: 400, y: 400 },
        velocity: { x: 0, y: 0 },
        damage: 15,
        damageType: 'ENERGY',
        radius: 5
      }
    ]);
    randSpy.mockReturnValue(0.99);

    service.updateTick(0.1);

    const tick2Entities: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const rebootingAgain = tick2Entities.find((e) => e.id === 'p1')!;
    const updatedStriker = tick2Entities.find((e) => e.id === 'p3')!;
    const updatedHitTarget = tick2Entities.find((e) => e.id === 'p4')!;

    expect(rebootingAgain.telemetry?.emergencyReboots).toBe(1);
    // ENERGY vs 5 shields (2x = 30 potential -> 5 shield dmg + overflow hull dmg > 15 HP) => killed enemy
    expect(updatedStriker.telemetry?.kills).toBe(1);
    expect(updatedStriker.telemetry?.damageDealt).toBeGreaterThanOrEqual(20);
    // Hit target took 15 ENERGY damage (10 shield + overflow hull)
    expect(updatedHitTarget.telemetry?.damageTaken).toBeGreaterThanOrEqual(20);

    randSpy.mockRestore();
  });

  /**
   * WHY: Reusing a drone CombatEntity across encounters must start with zeroed telemetry.
   */
  it('should reset player telemetry when initializeEncounter starts a new encounter', () => {
    const veteran = createMockEntity('p1', 'PLAYER', 200, 700);
    veteran.telemetry = {
      damageDealt: 500,
      kills: 4,
      damageTaken: 90,
      hitsEvaded: 3,
      gambitsTriggered: 7,
      gambitCounts: { act_hit_and_run: 7 },
      emergencyReboots: 2
    };
    const mission: MissionContract = {
      id: 'm1',
      targetName: 'Outpost',
      description: 'Test',
      difficulty: 'Tier I (Low)',
      durationSeconds: 60,
      expectedResistance: 'Light',
      enemyTypeId: 'SCYTHE_DRONE',
      potentialLoot: { polymerMin: 10, polymerMax: 10, scrapMin: 10, scrapMax: 10, creditsBonus: 10 }
    };

    service.initializeEncounter([veteran], mission, 0, { obstacles: [], hazards: [] });

    const initialized: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const player = initialized.find((e) => e.id === 'p1')!;
    expect(player.telemetry).toEqual({
      damageDealt: 0,
      kills: 0,
      damageTaken: 0,
      hitsEvaded: 0,
      gambitsTriggered: 0,
      gambitCounts: {},
      emergencyReboots: 0
    });
  });
});
