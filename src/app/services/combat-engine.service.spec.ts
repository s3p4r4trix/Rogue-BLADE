import { TestBed } from '@angular/core/testing';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';
import { RoutineService } from './routine.service';
import { BaseAIService } from './base-ai.service';
import { SteeringService } from './steering.service';
import { CombatEntity } from '../models/combat-model';
import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('CombatEngineService Integration', () => {
  let service: CombatEngineService;
  let mockStore: any;
  let mockSensorService: any;
  let mockRoutineService: any;
  let mockBaseAIService: any;
  let mockSteeringService: any;

  beforeEach(() => {
    mockStore = {
      isPaused: vi.fn(() => false),
      entities: vi.fn(),
      obstacles: vi.fn(() => []),
      projectiles: vi.fn(() => []),
      pulses: vi.fn(() => []),
      timeElapsed: vi.fn(() => 0),
      isFinished: vi.fn(() => false),
      success: vi.fn(() => false),
      logs: vi.fn(() => []),
      activePlayerId: vi.fn(() => null),
      setDeltaTime: vi.fn(),
      setEntities: vi.fn(),
      setProjectiles: vi.fn(),
      setPulses: vi.fn(),
      addLog: vi.fn(),
      addPulse: vi.fn(),
    };

    mockSensorService = {
      getEnemiesInRadar: vi.fn(() => []),
    };

    mockRoutineService = {
      evaluateGambits: vi.fn(() => null),
    };

    mockBaseAIService = {
      calculateDefaultBehavior: vi.fn(() => ({ x: 0, y: 0 })),
    };

    mockSteeringService = {
      calculateFinalVelocity: vi.fn((entity, desired) => desired),
    };

    TestBed.configureTestingModule({
      providers: [
        CombatEngineService,
        { provide: CombatStore, useValue: mockStore },
        { provide: SensorService, useValue: mockSensorService },
        { provide: RoutineService, useValue: mockRoutineService },
        { provide: BaseAIService, useValue: mockBaseAIService },
        { provide: SteeringService, useValue: mockSteeringService },
      ],
    });

    service = TestBed.inject(CombatEngineService);
  });

  const createMockEntity = (id: string, type: 'PLAYER' | 'ENEMY', x: number, y: number): CombatEntity => ({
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
      critMultiplier: 1.5,
    },
  });

  /**
   * WHY: Circle-vs-Circle collision is the primary physical constraint in the arena. 
   * If entities do not resolve overlap, they can "stack" indefinitely, making AoE attacks 
   * and targeting logic mathematically unpredictable.
   */
  it('should resolve Circle-vs-Circle collision between 1v1 entities', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    mockStore.entities.mockReturnValue([player, enemy]);

    service.updateTick(0.16);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;
    const updatedEnemy = updated.find(e => e.id === 'e1')!;

    expect(updatedPlayer.position.x).toBeLessThan(100);
    expect(updatedEnemy.position.x).toBeGreaterThan(110);
    expect(Math.abs(updatedEnemy.position.x - updatedPlayer.position.x)).toBeCloseTo(40);
  });

  /**
   * WHY: If two entities overlap perfectly (dist = 0), the normalization of the separation 
   * vector would result in division by zero, creating NaN coordinates that break the 
   * entire physics engine. The engine must handle this by providing a fallback push direction.
   */
  it('should handle perfect overlap without resulting in NaN coordinates', () => {
    const e1 = createMockEntity('e1', 'PLAYER', 100, 100);
    const e2 = createMockEntity('e2', 'PLAYER', 100, 100); // Perfect overlap
    mockStore.entities.mockReturnValue([e1, e2]);

    service.updateTick(0.16);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(isNaN(updated[0].position.x)).toBe(false);
    expect(isNaN(updated[0].position.y)).toBe(false);
    // Should be pushed apart from (100, 100)
    expect(updated[0].position).not.toEqual({ x: 100, y: 100 });
  });

  /**
   * WHY: Swarm combat is a core feature. Collision resolution uses an O(N^2) loop.
   * This test ensures that multi-entity overlaps are resolved gracefully and no 
   * entities are dropped from the state array during the process.
   */
  it('should resolve multiple simultaneous overlaps in a swarm cluster', () => {
    const entities = [
      createMockEntity('p1', 'PLAYER', 100, 100),
      createMockEntity('p2', 'PLAYER', 102, 100),
      createMockEntity('p3', 'PLAYER', 100, 102),
      createMockEntity('e1', 'ENEMY', 101, 101),
      createMockEntity('e2', 'ENEMY', 99, 99),
    ];
    mockStore.entities.mockReturnValue(entities);

    service.updateTick(0.16);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(updated.length).toBe(5);
    updated.forEach(e => {
      expect(isNaN(e.position.x)).toBe(false);
    });
  });

  /**
   * WHY: Game balance relies on heavy units having more inertia. 
   * This test verifies the kinematic scaling formula defined in core_mechanics.md 
   * (effectiveAcceleration = accel * (1 - weight/1000)).
   */
  it('should scale acceleration based on entity weight', () => {
    const lightEntity = createMockEntity('light', 'ENEMY', 100, 100);
    lightEntity.stats.weight = 100; // 0.899 mult (1 - 100/999)
    lightEntity.stats.acceleration = 100;
    const heavyEntity = createMockEntity('heavy', 'ENEMY', 200, 200);
    heavyEntity.stats.weight = 500; // 0.499 mult (1 - 500/999)
    heavyEntity.stats.acceleration = 100;

    mockStore.entities.mockReturnValue([lightEntity, heavyEntity]);
    mockBaseAIService.calculateDefaultBehavior.mockReturnValue({ x: 300, y: 0 });

    service.updateTick(1.0);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(updated.find(e => e.id === 'light')!.velocity.x).toBeCloseTo(89.99);
    expect(updated.find(e => e.id === 'heavy')!.velocity.x).toBeCloseTo(49.95);
  });

  /**
   * WHY: Glancing blows ensure that low-velocity contact still contributes to 
   * combat pressure. The mandatory state shift to ORBITING prevents "sticky" 
   * collision behavior where drones get stuck on enemy colliders.
   */
  it('should trigger glancing blow damage and deflection on non-striking collision', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.state = 'PATROLLING';
    player.velocity = { x: 50, y: 0 };
    player.stats.baseDamage = 20;
    enemy.stats.armorValue = 5;

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;
    expect(updated.find(e => e.id === 'e1')!.stats.hp).toBe(85); // (20 * 1.0) - 5
    expect(updatedPlayer.state).toBe('ORBITING');
  });

  /**
   * WHY: Kinetic momentum is the core damage mechanic for heavy drones. 
   * This test verifies that velocity-based multipliers (capped at 5x) are correctly 
   * applied and combined with armor type effectiveness.
   */
  it('should calculate full strike damage with kinetic momentum scaling', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.state = 'STRIKING';
    player.targetId = 'e1';
    player.velocity = { x: 200, y: 0 };
    player.stats.weight = 200;
    player.stats.baseDamage = 20;
    player.stats.damageType = 'KINETIC';
    enemy.stats.armorType = 'HEAVY_ARMOR'; // 1.5x mult
    enemy.stats.armorValue = 10;

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);
    vi.spyOn(Math, 'random').mockReturnValue(0.9); // No crit

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    // Momentum mult: 1 + (200*200)/10000 = 5.0 (cap)
    // Damage: 20 * 5 * 1.5 - 10 = 140. HP: 100 - 140 = 0.
    expect(updated.find(e => e.id === 'e1')!.stats.hp).toBe(0);
    vi.restoreAllMocks();
  });

  /**
   * WHY: EMP pulses must be neutralized by shields. If a drone has 1 shield point, 
   * it should absorb the shield collapse but remain active. Only shieldless 
   * drones are vulnerable to the STUNNED paralysis.
   */
  it('should strip shields then stun during EMP pulse sequence', () => {
    const source = createMockEntity('source', 'ENEMY', 100, 100);
    source.pulseTriggered = true;
    const target = createMockEntity('target', 'PLAYER', 150, 100);
    target.stats.shields = 1;

    mockStore.entities.mockReturnValue([source, target]);

    service.updateTick(0.1);
    let updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    let updatedTarget = updated.find(e => e.id === 'target')!;
    expect(updatedTarget.stats.shields).toBe(0);
    expect(updatedTarget.state).not.toBe('STUNNED');

    mockStore.entities.mockReturnValue([source, updatedTarget]);
    source.pulseTriggered = true;
    service.updateTick(0.1);
    updated = mockStore.setEntities.mock.calls[1][0];
    updatedTarget = updated.find(e => e.id === 'target')!;
    expect(updatedTarget.state).toBe('STUNNED');
  });

  /**
   * WHY: Projectiles allow hostiles to engage from a distance. They must 
   * de-spawn correctly upon impact to prevent multiple hits from the same 
   * bullet and apply damage based on the same effectiveness matrix as melee.
   */
  it('should de-spawn projectiles and apply damage on entity impact', () => {
    const target = createMockEntity('target', 'PLAYER', 200, 100);
    const projectile = {
      id: 'proj1',
      position: { x: 190, y: 100 },
      velocity: { x: 300, y: 0 },
      damage: 10,
      damageType: 'ENERGY' as const,
      sourceId: 'enemy-1',
      radius: 3
    };

    mockStore.entities.mockReturnValue([target]);
    mockStore.projectiles.mockReturnValue([projectile]);

    service.updateTick(0.05);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    expect(updated.find(e => e.id === 'target')!.stats.hp).toBe(90);
    expect(mockStore.setProjectiles).toHaveBeenCalledWith([]);
  });

  /**
   * WHY: If the engine encounters an empty entity list, it must return 
   * immediately and not attempt to patch the store with an empty array or 
   * enter loops that might expect at least one entity.
   */
  it('should handle an empty entity array without error', () => {
    mockStore.entities.mockReturnValue([]);
    expect(() => service.updateTick(0.16)).not.toThrow();
  });

  /**
   * WHY: If a player drone is targeting an entity that was destroyed in the 
   * same tick (targetId mismatch), the engine must gracefully skip combat 
   * resolution for that attacker to avoid null reference errors.
   */
  it('should ignore invalid targetIds during combat resolution', () => {
    const attacker = createMockEntity('p1', 'PLAYER', 100, 100);
    attacker.state = 'STRIKING';
    attacker.targetId = 'non-existent';
    
    mockStore.entities.mockReturnValue([attacker]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([]);

    expect(() => service.updateTick(0.16)).not.toThrow();
  });

  /**
   * WHY: If the player issues a direct action override (e.g. STRIKE), the engine 
   * must intercept the normal AI flow, deduct the energy cost, and set the appropriate cooldown.
   */
  it('should intercept normal AI and apply manual STRIKE override with cost and cooldown', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    player.commandOverride = 'STRIKE';
    player.stats.energy = 50;

    mockStore.entities.mockReturnValue([player]);
    mockStore.activePlayerId.mockReturnValue('p1');

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;

    expect(updatedPlayer.state).toBe('STRIKING');
    expect(updatedPlayer.stats.energy).toBe(21); // 50 - 30 cost + 1 regen
    expect(updatedPlayer.cooldowns?.strike).toBeCloseTo(4.0); // Cooldown set to 4.0 during this tick
  });

  /**
   * WHY: To prevent the death spiral, if a drone's energy drops to 0, it must 
   * trigger an emergency reboot which freezes it in place for 3 seconds.
   */
  it('should initiate emergency reboot on 0 energy and freeze movement', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    player.stats.energy = 0;
    player.velocity = { x: 50, y: 50 };

    mockStore.entities.mockReturnValue([player]);

    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;

    expect(updatedPlayer.state).toBe('REBOOTING');
    expect(updatedPlayer.velocity).toEqual({ x: 0, y: 0 });
  });

  /**
   * WHY: Drones in reboot state are highly vulnerable and take +50% damage 
   * from incoming attacks (both projectiles and strikes).
   */
  it('should multiply damage by 1.5 when the defender is in the REBOOTING state', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    player.state = 'REBOOTING';
    player.stats.armorValue = 0;

    const projectile = {
      id: 'proj1',
      position: { x: 100, y: 100 },
      velocity: { x: 0, y: 0 },
      damage: 20,
      damageType: 'ENERGY' as const,
      sourceId: 'enemy-1',
      radius: 5
    };

    mockStore.entities.mockReturnValue([player]);
    mockStore.projectiles.mockReturnValue([projectile]);

    service.updateTick(0.05);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;

    // Normal damage = 20. Reboot damage multiplier = 1.5. HP = 100 - 30 = 70.
    expect(updatedPlayer.stats.hp).toBe(70);
  });

  /**
   * WHY: After 3 seconds, a rebooting drone recovers to 30% energy and receives 
   * an energy recovery surge (+50% reactor efficiency) for 3 seconds.
   */
  it('should recover from reboot and trigger post-reboot energy surge', () => {
    const player = createMockEntity('p1', 'PLAYER', 100, 100);
    player.state = 'REBOOTING';
    player.stateTimer = 2.9; // Almost complete

    mockStore.entities.mockReturnValue([player]);

    service.updateTick(0.2); // Ticks past 3.0 seconds

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;

    expect(updatedPlayer.state).toBe('PATROLLING');
    expect(updatedPlayer.stats.energy).toBe(30); // 30% of max energy (100)
    expect(updatedPlayer.rebootSurgeTimer).toBeCloseTo(3.0);
  });

  /**
   * WHY: Tangential deflection during glancing blows prevents stuck states by
   * computing a velocity tangent to the target collider and applying friction / speed clamp.
   */
  it('should compute correct tangential deflection and clamp speed for glancing blows', () => {
    const player = createMockEntity('p1', 'PLAYER', 105, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.state = 'PATROLLING';
    player.velocity = { x: 200, y: 0 };
    player.stats.acceleration = 0; // Prevent speed change during update tick mapping
    player.stats.maxSpeed = 300;

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);

    // Speed of 200. Friction = 0.8 => 160. Clamp floor is 300 * 0.4 = 120. 160 > 120, so 160 is used.
    // At player newX = 125, player is to the right of enemy (110). Normal is (1, 0).
    // t1: (0, 1), t2: (0, -1). dot(refDir, t1) = 0 >= 0, so t1 is picked.
    // Expected velocity: (0, 160)
    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;
    expect(updatedPlayer.state).toBe('ORBITING');
    expect(updatedPlayer.velocity.x).toBeCloseTo(0);
    expect(updatedPlayer.velocity.y).toBeCloseTo(160);

    // Test clamping with low speed: speed = 40.
    // Player newX = 105 + 40 * 0.1 = 109 (left of enemy 110). Normal is (-1, 0).
    // t1: (0, -1), t2: (0, 1). dot(refDir, t1) = 0 >= 0, so t1 is picked.
    // Friction = 0.8 => 32. Clamp floor is 120. Expected velocity: (0, -120)
    mockStore.setEntities.mockClear();
    player.velocity = { x: 40, y: 0 };
    service.updateTick(0.1);

    const updatedLowSpeed: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayerLowSpeed = updatedLowSpeed.find(e => e.id === 'p1')!;
    expect(updatedPlayerLowSpeed.velocity.x).toBeCloseTo(0);
    expect(updatedPlayerLowSpeed.velocity.y).toBeCloseTo(-120);
  });

  /**
   * WHY: Tangential deflection during full strikes ensures player drones exit strikes
   * tangentially to the target's boundary, preserving kinetic momentum.
   */
  it('should compute correct tangential deflection and clamp speed for strikes', () => {
    const player = createMockEntity('p1', 'PLAYER', 105, 100);
    const enemy = createMockEntity('e1', 'ENEMY', 110, 100);
    player.state = 'STRIKING';
    player.targetId = 'e1';
    player.velocity = { x: 200, y: 0 };
    player.stats.acceleration = 0;
    player.stats.maxSpeed = 300;

    mockStore.entities.mockReturnValue([player, enemy]);
    mockSensorService.getEnemiesInRadar.mockReturnValue([enemy]);

    // Speed of 200. Friction = 0.8 => 160. Clamp floor = 120. Expected: (0, 160)
    service.updateTick(0.1);

    const updated: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayer = updated.find(e => e.id === 'p1')!;
    expect(updatedPlayer.state).toBe('ORBITING');
    expect(updatedPlayer.velocity.x).toBeCloseTo(0);
    expect(updatedPlayer.velocity.y).toBeCloseTo(160);

    // Test clamping with low speed: speed = 40. Expected: (0, -120)
    mockStore.setEntities.mockClear();
    player.velocity = { x: 40, y: 0 };
    service.updateTick(0.1);

    const updatedLowSpeed: CombatEntity[] = mockStore.setEntities.mock.calls[0][0];
    const updatedPlayerLowSpeed = updatedLowSpeed.find(e => e.id === 'p1')!;
    expect(updatedPlayerLowSpeed.velocity.x).toBeCloseTo(0);
    expect(updatedPlayerLowSpeed.velocity.y).toBeCloseTo(-120);
  });

  describe('Stuck Detection and Space-Aware Escape Behavior', () => {
    it('should increment stuckTimer when player drone speed is below 20% maxSpeed', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.velocity = { x: 30, y: 0 }; // 30 < 200 * 0.2 = 40
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.stuckTimer).toBeCloseTo(0.1);
      expect(updated.escapeTimer).toBeUndefined();
    });

    it('should reset stuckTimer when speed recovers above 20% maxSpeed', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.velocity = { x: 50, y: 0 }; // 50 > 40
      player.stuckTimer = 0.3;
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.stuckTimer).toBe(0);
    });

    it('should trigger escape when stuck duration reaches limit and sweep directions', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.velocity = { x: 10, y: 0 }; // Stuck
      player.stuckTimer = 0.45; // Triggers escape with deltaTime = 0.1
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.stuckTimer).toBe(0);
      expect(updated.escapeTimer).toBe(0.5);
      expect(updated.escapeDirection).toBeDefined();
      expect(updated.escapeDirection.x).toBeCloseTo(Math.cos(45 * Math.PI / 180));
      expect(updated.escapeDirection.y).toBeCloseTo(Math.sin(45 * Math.PI / 180));
    });

    it('should override desiredVelocity to maxSpeed in escapeDirection during escape mode', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.escapeDirection = { x: 0, y: 1 };
      player.escapeTimer = 0.4;
      player.velocity = { x: 0, y: 0 };
      player.stats.acceleration = 1000;
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.velocity.y).toBeGreaterThan(0);
      expect(updated.escapeTimer).toBeCloseTo(0.3);
    });

    it('should terminate escape mode when speed recovers to >= 50% maxSpeed', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.escapeDirection = { x: 1, y: 0 };
      player.escapeTimer = 0.4;
      player.velocity = { x: 105, y: 0 }; // 105 >= 100
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.escapeTimer).toBeUndefined();
      expect(updated.escapeDirection).toBeUndefined();
      expect(updated.stuckTimer).toBe(0);
    });

    it('should terminate escape mode on timeout', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.stats.maxSpeed = 200;
      player.escapeDirection = { x: 1, y: 0 };
      player.escapeTimer = 0.05;
      player.velocity = { x: 20, y: 0 };
      mockStore.entities.mockReturnValue([player]);

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.escapeTimer).toBeUndefined();
      expect(updated.escapeDirection).toBeUndefined();
    });

    it('should propagate state machine mutations back from updatedEntityForAI', () => {
      const player = createMockEntity('p1', 'PLAYER', 100, 100);
      player.state = 'PATROLLING';
      mockStore.entities.mockReturnValue([player]);
      mockBaseAIService.calculateDefaultBehavior.mockImplementation((entity: CombatEntity) => {
        entity.state = 'PURSUING';
        entity.waypoint = { x: 400, y: 400 };
        return { x: 100, y: 100 };
      });

      service.updateTick(0.1);

      const updated = mockStore.setEntities.mock.calls[0][0][0];
      expect(updated.state).toBe('PURSUING');
      expect(updated.waypoint).toEqual({ x: 400, y: 400 });
    });
  });
});

