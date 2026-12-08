import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BehaviorContext, CombatEntity } from '../models/combat-model';
import { BaseAIService } from './base-ai.service';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';

describe('BaseAIService', () => {
  let service: BaseAIService;
  let sensorServiceMock: any;
  let combatStoreMock: any;

  const createMockEntity = (overrides: Partial<CombatEntity> = {}): CombatEntity => ({
    id: 'test-id',
    name: 'Test Unit',
    type: 'PLAYER',
    position: { x: 100, y: 100 },
    z: 0,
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
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 0,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 200,
      acceleration: 100,
      weight: 100,
      baseDamage: 10,
      damageType: 'KINETIC',
      critChance: 0,
      critMultiplier: 1.5
    },
    state: 'PATROLLING',
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 15,
    color: 'blue',
    hitFlash: 0,
    gambits: [],
    ...overrides
  });

  beforeEach(() => {
    sensorServiceMock = {
      checkLineOfSight: vi.fn(),
      getBlockingObstacle: vi.fn(),
      getEnemiesInRadar: vi.fn()
    };

    combatStoreMock = {
      projectiles: vi.fn(() => []),
      setProjectiles: vi.fn(),
      addLog: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        BaseAIService,
        { provide: SensorService, useValue: sensorServiceMock },
        { provide: CombatStore, useValue: combatStoreMock }
      ]
    });

    service = TestBed.inject(BaseAIService);
  });

  /**
   * WHY: Sanity check verifying Angular DI resolution of BaseAIService with mocked dependencies.
   */
  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('Immutable State Transitions & Default Behaviors', () => {
    /**
     * WHY: Transitioning from PATROLLING to PURSUING initiates melee engagement for player drones
     * without mutating the input entity snapshot from the start of the frame.
     */
    it('should transition from PATROLLING to PURSUING immutably when target is acquired (PLAYER)', () => {
      const entity = createMockEntity({ state: 'PATROLLING' });
      const target = createMockEntity({ id: 'target-id', type: 'ENEMY' });
      const context: BehaviorContext = { currentTarget: target, deltaTime: 0.016 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.entity.state).toBe('PURSUING');
      expect(entity.state).toBe('PATROLLING');
    });

    /**
     * WHY: Enemy hostiles transition to SHOOTING and emit spawned projectiles in AIBehaviorResult
     * rather than mutating CombatStore mid-map.
     */
    it('should transition from PATROLLING to SHOOTING and emit projectiles cleanly (ENEMY)', () => {
      const entity = createMockEntity({ state: 'PATROLLING', type: 'ENEMY', retaliationTimer: 2.5 });
      const target = createMockEntity({ id: 'target-id', type: 'PLAYER', position: { x: 250, y: 100 } });
      const context: BehaviorContext = { currentTarget: target, deltaTime: 0.016 } as BehaviorContext;

      const patrolResult = service.calculateDefaultBehavior(entity, context);
      expect(patrolResult.entity.state).toBe('SHOOTING');
      expect(patrolResult.entity.stateTimer).toBe(0);

      const shootResult = service.calculateDefaultBehavior(patrolResult.entity, context);
      expect(shootResult.spawnedProjectiles?.length).toBe(1);
      expect(shootResult.spawnedProjectiles?.[0].radius).toBe(3);
      expect(combatStoreMock.setProjectiles).not.toHaveBeenCalled();
    });

    /**
     * WHY: Losing target during STRIKING must shift the drone to SEARCHING to sweep lastSeenPos
     * without freezing in place or mutating the input entity.
     */
    it('should transition to SEARCHING if target is lost during STRIKING', () => {
      const entity = createMockEntity({ state: 'STRIKING' });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0.016 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.entity.state).toBe('SEARCHING');
      expect(result.entity.stateTimer).toBe(0);
      expect(entity.state).toBe('STRIKING');
    });

    /**
     * WHY: SEARCHING expires after SEARCH_TOTAL_TIME (3.0s) so drones do not loiter indefinitely.
     */
    it('should transition from SEARCHING to PATROLLING after timeout', () => {
      const entity = createMockEntity({
        state: 'SEARCHING',
        stateTimer: 3.1,
        lastSeenPos: { x: 50, y: 50 }
      });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0.016 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.entity.state).toBe('PATROLLING');
      expect(result.desiredVelocity).toEqual({ x: 0, y: 0 });
    });
  });

  describe('Stun & Recovery Mechanics', () => {
    /**
     * WHY: Paralyzed entities must emit zero desired velocity while advancing stateTimer cleanly.
     */
    it('should strictly return zero velocity while STUNNED regardless of target presence', () => {
      const entity = createMockEntity({ state: 'STUNNED', stateTimer: 0.5 });
      const target = createMockEntity({ id: 'target' });
      const context: BehaviorContext = { currentTarget: target, deltaTime: 0.1 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.desiredVelocity).toEqual({ x: 0, y: 0 });
      expect(result.entity.state).toBe('STUNNED');
      expect(result.entity.stateTimer).toBe(0.6);
      expect(entity.stateTimer).toBe(0.5);
    });

    /**
     * WHY: Exactly at 1.5s, STUNNED must clear to PATROLLING with EMP grounding immunity active.
     */
    it('should recover to PATROLLING at 1.5s stun duration with EMP grounding active', () => {
      const entity = createMockEntity({ state: 'STUNNED', stateTimer: 1.45 });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0.05 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.entity.state).toBe('PATROLLING');
      expect(result.entity.stateTimer).toBe(0);
      expect(result.entity.empGroundingTimer).toBeGreaterThan(0);
    });

    /**
     * WHY: Zero deltaTime must freeze state progression safely.
     */
    it('should handle zero deltaTime without state progression', () => {
      const entity = createMockEntity({ state: 'STUNNED', stateTimer: 0.5 });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.entity.stateTimer).toBe(0.5);
    });
  });

  describe('Kinematic Outliers', () => {
    /**
     * WHY: Zero maxSpeed must emit zero velocity rather than NaN or Infinity.
     */
    it('should return zero velocity if entity maxSpeed is zero', () => {
      const entity = createMockEntity({
        state: 'PATROLLING',
        stats: { ...createMockEntity().stats, maxSpeed: 0 },
        waypoint: { x: 500, y: 500 }
      });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0.016 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(result.desiredVelocity).toEqual({ x: 0, y: 0 });
    });

    /**
     * WHY: Exact overlap with the patrol waypoint must assign a new waypoint safely without NaN.
     */
    it('should handle perfect overlap with waypoint during PATROLLING', () => {
      const pos = { x: 100, y: 100 };
      const entity = createMockEntity({ state: 'PATROLLING', position: pos, waypoint: pos });
      const context: BehaviorContext = { currentTarget: null, deltaTime: 0.016 } as BehaviorContext;

      const result = service.calculateDefaultBehavior(entity, context);

      expect(Number.isNaN(result.desiredVelocity.x)).toBe(false);
      expect(Number.isNaN(result.desiredVelocity.y)).toBe(false);
      expect(result.entity.waypoint).not.toEqual(pos);
    });
  });

  describe('Swarm Withdrawal & Chaos Mode', () => {
    /**
     * WHY: core_mechanics.md Sec 8.9 requires FLEEING drones (when >= 2 active players exist) to steer
     * away from enemy centroid at 1.20x speed, while the last remaining drone cancels FLEEING.
     */
    it('should steer FLEEING away from enemy centroid at 1.20x speed and cancel when last active', () => {
      const fleeing = createMockEntity({ id: 'p1', state: 'FLEEING', position: { x: 400, y: 400 } });
      const ally = createMockEntity({ id: 'p2', state: 'PURSUING', position: { x: 200, y: 700 } });
      const enemy = createMockEntity({ id: 'e1', type: 'ENEMY', position: { x: 400, y: 200 } });

      const fleeRes = service.calculateDefaultBehavior(fleeing, {
        currentTarget: null,
        deltaTime: 0.016,
        entities: [fleeing, ally, enemy]
      } as BehaviorContext);
      expect(fleeRes.desiredVelocity.y).toBeCloseTo(240, 1); // 200 * 1.20 away from y=200

      const lastStandingRes = service.calculateDefaultBehavior(fleeing, {
        currentTarget: null,
        deltaTime: 0.016,
        entities: [fleeing, enemy]
      } as BehaviorContext);
      expect(lastStandingRes.entity.state).toBe('PATROLLING');
      expect(lastStandingRes.desiredVelocity).toEqual({ x: 0, y: 0 });
    });

    /**
     * WHY: WITHDRAWN drones must remain completely stationary and inactive.
     */
    it('should return zero velocity when WITHDRAWN', () => {
      const withdrawn = createMockEntity({ id: 'p1', state: 'WITHDRAWN' });
      const res = service.calculateDefaultBehavior(withdrawn, {
        currentTarget: null,
        deltaTime: 0.016
      } as BehaviorContext);
      expect(res.entity.state).toBe('WITHDRAWN');
      expect(res.desiredVelocity).toEqual({ x: 0, y: 0 });
    });

    /**
     * WHY: core_mechanics.md Sec 2.H specifies that 5.0s Chaos Mode causes erratic movement
     * by perturbing steering direction while preserving speed, without overriding STUNNED/REBOOTING/FLEEING/WITHDRAWN.
     */
    it('should apply Chaos Mode angular jitter during active steering and skip disabled states', () => {
      vi.spyOn(Math, 'random').mockReturnValue(1.0); // max +0.85 rad jitter
      const activeChaos = createMockEntity({
        id: 'p-chaos',
        state: 'PATROLLING',
        chaosTimer: 3.0,
        waypoint: { x: 600, y: 100 }
      });
      const chaosRes = service.calculateDefaultBehavior(activeChaos, {
        currentTarget: null,
        deltaTime: 0.016
      } as BehaviorContext);

      const baseSpeed = Math.hypot(chaosRes.desiredVelocity.x, chaosRes.desiredVelocity.y);
      expect(baseSpeed).toBeCloseTo(200, 1);

      const normal = createMockEntity({
        id: 'p-norm',
        state: 'PATROLLING',
        chaosTimer: 0,
        waypoint: { x: 600, y: 100 }
      });
      const normalRes = service.calculateDefaultBehavior(normal, {
        currentTarget: null,
        deltaTime: 0.016
      } as BehaviorContext);
      const angleDiff = Math.abs(
        Math.atan2(chaosRes.desiredVelocity.y, chaosRes.desiredVelocity.x) -
          Math.atan2(normalRes.desiredVelocity.y, normalRes.desiredVelocity.x)
      );
      expect(angleDiff).toBeGreaterThan(0.1);
      expect(angleDiff).toBeLessThanOrEqual(0.95);

      // Disabled / extraction states must not be perturbed by Chaos jitter
      for (const state of ['STUNNED', 'REBOOTING', 'FLEEING', 'WITHDRAWN'] as const) {
        const ally = createMockEntity({ id: 'p-ally', state: 'PURSUING', position: { x: 200, y: 700 } });
        const enemy = createMockEntity({ id: 'e1', type: 'ENEMY', position: { x: 400, y: 200 } });
        const unit = createMockEntity({ id: 'p-state', state, chaosTimer: 3.0, position: { x: 400, y: 400 } });
        const res = service.calculateDefaultBehavior(unit, {
          currentTarget: null,
          deltaTime: 0.016,
          entities: [unit, ally, enemy]
        } as BehaviorContext);
        if (state === 'FLEEING') {
          // Purely away from y=200 -> straight +Y (x == 0) with no angular jitter
          expect(res.desiredVelocity.x).toBeCloseTo(0, 5);
          expect(res.desiredVelocity.y).toBeCloseTo(240, 1);
        } else {
          expect(res.desiredVelocity).toEqual({ x: 0, y: 0 });
        }
      }
    });
  });
});
