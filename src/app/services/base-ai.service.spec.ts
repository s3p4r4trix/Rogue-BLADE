import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { BehaviorContext, CombatEntity } from '../models/combat-model';
import { calculatePredictiveAimDirection } from '../utils/navigation.utils';
import { BaseAIService } from './base-ai.service';
import { CombatStore } from './combat-store';
import { SensorService } from './sensor.service';

describe('BaseAIService', () => {
  let service: BaseAIService;
  let sensorServiceMock: any;
  let combatStoreMock: any;

  const createContext = (overrides: Partial<BehaviorContext> = {}): BehaviorContext =>
    ({
      entities: [],
      obstacles: [],
      projectiles: [],
      pulses: [],
      deltaTime: 0.016,
      timeElapsed: 0,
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
      currentTarget: null,
      ...overrides
    }) as BehaviorContext;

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

  afterEach(() => {
    vi.restoreAllMocks();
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

  describe('Patrol Progress Watchdog (Sec 8.4)', () => {
    const farWaypoint = { x: 700, y: 100 };
    const context = (deltaTime: number): BehaviorContext => ({ currentTarget: null, deltaTime }) as BehaviorContext;

    /**
     * WHY: A drone that keeps moving but never closes on its waypoint (squadmates blocking each other under
     * cover) never trips the speed-based stuck escape. Without the watchdog it patrols that leg forever and
     * the fight cannot settle, so the leg must end after PATROL_STALL_TIMEOUT without progress.
     */
    it('should advance to a new waypoint after 3s without closing on the current one', () => {
      let entity = createMockEntity({ state: 'PATROLLING', position: { x: 100, y: 700 }, waypoint: farWaypoint });
      for (let tick = 0; tick < 2.9 * 30; tick++) {
        entity = service.calculateDefaultBehavior(entity, context(1 / 30)).entity;
      }
      expect(entity.waypoint).toEqual(farWaypoint);

      for (let tick = 0; tick < 0.3 * 30; tick++) {
        entity = service.calculateDefaultBehavior(entity, context(1 / 30)).entity;
      }
      expect(entity.waypoint).not.toEqual(farWaypoint);
      expect(entity.patrolStallTimer).toBeLessThan(0.5);
    });

    /**
     * WHY: A unit that is genuinely closing on its waypoint must never be rerouted, or patrol would
     * dither on long legs; each PATROL_PROGRESS_MIN_GAIN of progress resets the stall timer.
     */
    it('should keep the waypoint while distance keeps shrinking', () => {
      let entity = createMockEntity({ state: 'PATROLLING', position: { x: 100, y: 700 }, waypoint: farWaypoint });
      for (let tick = 0; tick < 10 * 30; tick++) {
        entity = { ...entity, position: { x: entity.position.x + 1, y: entity.position.y - 1 } };
        entity = service.calculateDefaultBehavior(entity, context(1 / 30)).entity;
      }
      expect(entity.waypoint).toEqual(farWaypoint);
    });
  });

  describe('Patrol watchdog state hygiene', () => {
    /**
     * WHY: Trackers left over from before a chase must not make the first leg after SEARCHING look stalled;
     * the stale best distance (40px) would never be beaten from 800px away and the leg would be cut at 3s.
     */
    it('should clear patrol trackers when the unit leaves PATROLLING and keep a closing leg afterwards', () => {
      const waypoint = { x: 700, y: 100 };
      const context = { currentTarget: null, deltaTime: 1 / 30 } as BehaviorContext;
      let entity = createMockEntity({
        state: 'PATROLLING', position: { x: 660, y: 100 }, waypoint, patrolBestDistance: 40, patrolStallTimer: 2.9
      });
      const pursued = service.calculateDefaultBehavior(entity, { ...context, currentTarget: createMockEntity({ id: 'foe', type: 'ENEMY' }) });
      expect(pursued.entity.state).toBe('PURSUING');
      expect(pursued.entity.patrolBestDistance).toBeUndefined();
      expect(pursued.entity.patrolStallTimer).toBeUndefined();

      entity = { ...pursued.entity, state: 'PATROLLING', position: { x: 100, y: 700 } };
      for (let tick = 0; tick < 10 * 30; tick++) {
        entity = { ...entity, position: { x: entity.position.x + 1, y: entity.position.y - 1 } };
        entity = service.calculateDefaultBehavior(entity, context).entity;
      }
      expect(entity.waypoint).toEqual(waypoint);
    });

    /**
     * WHY: A NaN or undefined deltaTime must not permanently disable the stall watchdog (NaN >= 3 is false forever).
     */
    it('should ignore a non-finite deltaTime and still end a stalled leg', () => {
      const waypoint = { x: 700, y: 100 };
      let entity = createMockEntity({ state: 'PATROLLING', position: { x: 100, y: 700 }, waypoint });
      entity = service.calculateDefaultBehavior(entity, { currentTarget: null, deltaTime: 1 / 30 } as BehaviorContext).entity;
      entity = service.calculateDefaultBehavior(entity, { currentTarget: null, deltaTime: undefined } as unknown as BehaviorContext).entity;
      expect(Number.isNaN(entity.patrolStallTimer)).toBe(false);
      for (let tick = 0; tick < 4 * 30; tick++) {
        entity = service.calculateDefaultBehavior(entity, { currentTarget: null, deltaTime: 1 / 30 } as BehaviorContext).entity;
      }
      expect(entity.waypoint).not.toEqual(waypoint);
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

  describe('Wave 5.5 Fluid Base AI Movement', () => {
    /**
     * WHY: Curved ORBITING must combine outward and tangential vectors at full speed, and transitioning
     * from ORBITING -> PURSUING must immediately emit pursuit velocity with zero (0,0) halt frame.
     */
    it('should execute curved ORBITING arc and transition seamlessly to PURSUING without (0,0) halt', () => {
      sensorServiceMock.checkLineOfSight.mockReturnValue(true);
      const target = createMockEntity({ id: 'e1', type: 'ENEMY', position: { x: 400, y: 200 } });
      const orbiting = createMockEntity({
        id: 'p-orbit',
        state: 'ORBITING',
        stateTimer: 0.2,
        position: { x: 400, y: 260 },
        velocity: { x: 100, y: 120 }
      });

      const midOrbit = service.calculateDefaultBehavior(
        orbiting,
        createContext({ currentTarget: target })
      );
      expect(midOrbit.entity.state).toBe('ORBITING');
      expect(Math.hypot(midOrbit.desiredVelocity.x, midOrbit.desiredVelocity.y)).toBeCloseTo(200, 1);
      expect(Math.abs(midOrbit.desiredVelocity.x)).toBeGreaterThan(20);
      expect(midOrbit.desiredVelocity.y).toBeGreaterThan(20);

      // Crossing retreatDistance (105u) must hand off directly into PURSUING at full maxSpeed
      const finishingOrbit = createMockEntity({
        id: 'p-orbit',
        state: 'ORBITING',
        stateTimer: 0.3,
        position: { x: 400, y: 315 }, // 115u >= 105u
        velocity: { x: 80, y: 150 }
      });
      const handoff = service.calculateDefaultBehavior(
        finishingOrbit,
        createContext({ currentTarget: target })
      );
      expect(handoff.entity.state).toBe('PURSUING');
      expect(Math.hypot(handoff.desiredVelocity.x, handoff.desiredVelocity.y)).toBeCloseTo(200, 1);
      expect(handoff.desiredVelocity.y).toBeLessThan(0);

      // Wave 6.5 high-G whip-turn: near 0.45s completion bends back inward (negative outward y)
      // and extended Hit & Run stays in ORBITING past 0.45s until 0.65s / 155u
      const lateWhip = createMockEntity({
        id: 'p-orbit',
        state: 'ORBITING',
        stateTimer: 0.38,
        position: { x: 400, y: 270 }, // 70u < 105u
        velocity: { x: 140, y: 40 }
      });
      const whipRes = service.calculateDefaultBehavior(
        lateWhip,
        createContext({ currentTarget: target })
      );
      expect(whipRes.entity.state).toBe('ORBITING');
      expect(whipRes.desiredVelocity.y).toBeLessThan(0); // Bending back inward toward target at y=200

      const extendedOrbit = createMockEntity({
        id: 'p-orbit',
        state: 'ORBITING',
        postHitExtendedRetreat: true,
        stateTimer: 0.48,
        position: { x: 400, y: 310 }, // 110u < 155u, 0.48s < 0.65s
        velocity: { x: 100, y: 100 }
      });
      const extMid = service.calculateDefaultBehavior(
        extendedOrbit,
        createContext({ currentTarget: target })
      );
      expect(extMid.entity.state).toBe('ORBITING');
      const extDone = service.calculateDefaultBehavior(
        { ...extendedOrbit, stateTimer: 0.64 },
        createContext({ currentTarget: target })
      );
      expect(extDone.entity.state).toBe('PURSUING');

      // Zero-distance overlap on ORBITING -> PURSUING handoff never emits a (0,0) halt frame
      const overlapOrbit = createMockEntity({
        id: 'p-overlap',
        state: 'ORBITING',
        stateTimer: 0.44,
        position: { x: 400, y: 200 },
        velocity: { x: 180, y: 0 }
      });
      const overlapRes = service.calculateDefaultBehavior(
        overlapOrbit,
        createContext({ currentTarget: target, deltaTime: 0.05 })
      );
      expect(Math.hypot(overlapRes.desiredVelocity.x, overlapRes.desiredVelocity.y)).toBeGreaterThan(0);

      // Low-speed close-range orbit expiry re-enters ORBITING steering away from target (not into it)
      const slowCloseOrbit = createMockEntity({
        id: 'p-slow-close',
        state: 'ORBITING',
        stateTimer: 0.44,
        position: { x: 375, y: 200 }, // 25u <= meleeRange
        velocity: { x: 30, y: 0 } // < 40% of 200 = 80
      });
      const slowCloseRes = service.calculateDefaultBehavior(
        slowCloseOrbit,
        createContext({ currentTarget: target, deltaTime: 0.05 })
      );
      expect(slowCloseRes.entity.state).toBe('ORBITING');
      expect(slowCloseRes.desiredVelocity.x).toBeLessThanOrEqual(0);
    });

    /**
     * WHY: Long-range PURSUING curves into a flanking approach (>= 200u) and straightens onto the
     * direct strike line inside 90u so drones hit targets cleanly.
     */
    it('should curve PURSUING at long range and straighten within 90u', () => {
      sensorServiceMock.checkLineOfSight.mockReturnValue(true);
      const target = createMockEntity({ id: 'e1', type: 'ENEMY', position: { x: 400, y: 100 } });

      const farDrone = createMockEntity({
        id: 'p-curve',
        state: 'PURSUING',
        position: { x: 400, y: 400 } // 300u away
      });
      const farResult = service.calculateDefaultBehavior(
        farDrone,
        createContext({ currentTarget: target })
      );
      expect(Math.abs(farResult.desiredVelocity.x)).toBeGreaterThan(30);
      expect(farResult.desiredVelocity.y).toBeLessThan(-100);

      const closeDrone = createMockEntity({
        id: 'p-curve',
        state: 'PURSUING',
        position: { x: 400, y: 175 } // 75u away <= 90u
      });
      const closeResult = service.calculateDefaultBehavior(
        closeDrone,
        createContext({ currentTarget: target })
      );
      expect(closeResult.desiredVelocity.x).toBeCloseTo(0, 4);
      expect(closeResult.desiredVelocity.y).toBeCloseTo(-200, 3);
    });

    /**
     * WHY: PATROLLING must sweep deterministically around the arena center without Math.random()
     * and skip waypoints overlapping obstacles.
     */
    it('should patrol deterministically around arena center and skip obstacle-blocked slots', () => {
      const randomSpy = vi.spyOn(Math, 'random');
      const drone = createMockEntity({ id: 'patrol-1', state: 'PATROLLING', position: { x: 400, y: 700 } });
      const res1 = service.calculateDefaultBehavior(drone, createContext());
      const res2 = service.calculateDefaultBehavior(drone, createContext());

      expect(randomSpy).not.toHaveBeenCalled();
      expect(res1.entity.waypoint).toEqual(res2.entity.waypoint);
      const distFromCenter = Math.hypot(
        res1.entity.waypoint!.x - COMBAT_CONFIG.ARENA_SIZE / 2,
        res1.entity.waypoint!.y - COMBAT_CONFIG.ARENA_SIZE / 2
      );
      expect(distFromCenter).toBeCloseTo(COMBAT_CONFIG.BASE_AI_MOVEMENT.PATROL_SWEEP_RADIUS, 1);

      // Block the chosen slot and verify it picks an unobstructed alternate slot
      const blockedWp = res1.entity.waypoint!;
      const obstacle = {
        id: 'obs-wp',
        x: blockedWp.x - 40,
        y: blockedWp.y - 40,
        width: 80,
        height: 80,
        zHeight: 50
      };
      const resAvoid = service.calculateDefaultBehavior(
        drone,
        createContext({ obstacles: [obstacle] })
      );
      expect(resAvoid.entity.waypoint).not.toEqual(blockedWp);
    });
  });

  describe('Wave 5.5 Zenith Archetype AI & Predictive Lead-Aim', () => {
    /**
     * WHY: Each of the 4 Zenith archetypes must exhibit distinct spatial positioning while SHOOTING:
     * Scythe kites/strafes, Guardian anchors to LOS-preserving cover corners, Phalanx screens allies,
     * and EMP Warden weaves at standoff then dives to pulse range when charged.
     */
    it('should drive distinct movement roles for Scythe, Guardian, Phalanx, and EMP Warden', () => {
      const player = createMockEntity({
        id: 'p1',
        type: 'PLAYER',
        position: { x: 400, y: 500 },
        velocity: { x: 0, y: 0 }
      });

      // 1. SCYTHE_DRONE: kites away when inside 210u, strafes laterally inside [210, 300]u
      const scytheClose = createMockEntity({
        id: 'e-scythe',
        type: 'ENEMY',
        archetype: 'SCYTHE_DRONE',
        state: 'SHOOTING',
        position: { x: 400, y: 380 } // 120u < 210u
      });
      const scytheKite = service.calculateDefaultBehavior(
        scytheClose,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          entities: [scytheClose, player]
        })
      );
      expect(scytheKite.desiredVelocity.y).toBeLessThan(0); // Moves away from y=500

      // 2. GUARDIAN_UNIT: biases strafe toward LOS-preserving obstacle corner
      sensorServiceMock.checkLineOfSight.mockReturnValue(true);
      const guardian = createMockEntity({
        id: 'e-guardian',
        type: 'ENEMY',
        archetype: 'GUARDIAN_UNIT',
        state: 'SHOOTING',
        position: { x: 400, y: 250 }
      });
      const coverBox = { id: 'c1', x: 520, y: 220, width: 60, height: 60, zHeight: 50 };
      const guardianNoObs = service.calculateDefaultBehavior(
        guardian,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          entities: [guardian, player]
        })
      );
      const guardianWithObs = service.calculateDefaultBehavior(
        guardian,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          obstacles: [coverBox],
          entities: [guardian, player]
        })
      );
      expect(guardianWithObs.desiredVelocity.x).not.toBeCloseTo(guardianNoObs.desiredVelocity.x, 1);

      // 3. PHALANX_TANK: screens ahead of allies toward target, or advances when solo at > 175u
      const allyScythe = createMockEntity({
        id: 'e-ally',
        type: 'ENEMY',
        archetype: 'SCYTHE_DRONE',
        position: { x: 400, y: 150 }
      });
      const phalanxBehind = createMockEntity({
        id: 'e-phalanx',
        type: 'ENEMY',
        archetype: 'PHALANX_TANK',
        state: 'SHOOTING',
        position: { x: 400, y: 90 }
      });
      const phalanxScreen = service.calculateDefaultBehavior(
        phalanxBehind,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          entities: [phalanxBehind, allyScythe, player]
        })
      );
      expect(phalanxScreen.desiredVelocity.y).toBeGreaterThan(0); // Advances past ally toward player

      // 4. EMP_WARDEN: stays in standoff during cooldown, dives when charging, pulses only in aoeRadius
      const wardenCooldown = createMockEntity({
        id: 'e-warden',
        type: 'ENEMY',
        archetype: 'EMP_WARDEN',
        state: 'SHOOTING',
        position: { x: 400, y: 310 }, // 190u away: inside cooldown standoff [155, 215]u
        retaliationTimer: 0.5,
        stats: { ...createMockEntity().stats, aoeRadius: 150, pulseCooldownSeconds: 4.0 }
      });
      const wardenStandOff = service.calculateDefaultBehavior(
        wardenCooldown,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          entities: [wardenCooldown, player]
        })
      );
      expect(Math.abs(wardenStandOff.desiredVelocity.x)).toBeGreaterThan(50);

      const wardenCharging = { ...wardenCooldown, retaliationTimer: 3.5 }; // 0.5s until pulse <= 1.2s
      const wardenDive = service.calculateDefaultBehavior(
        wardenCharging,
        createContext({
          currentTarget: player,
          timeElapsed: 0.5,
          entities: [wardenCharging, player]
        })
      );
      expect(wardenDive.desiredVelocity.y).toBeGreaterThan(40); // Dives toward player at y=500

      // Ready to pulse at 190u (> 150u aoeRadius) must NOT trigger pulse
      const wardenOutOfRange = { ...wardenCooldown, retaliationTimer: 4.1 };
      const noPulseRes = service.calculateDefaultBehavior(
        wardenOutOfRange,
        createContext({
          currentTarget: player,
          entities: [wardenOutOfRange, player]
        })
      );
      expect(noPulseRes.entity.pulseTriggered).toBeFalsy();

      // Ready to pulse at 120u (<= 150u aoeRadius) triggers pulse
      const wardenInRange = { ...wardenOutOfRange, position: { x: 400, y: 380 } };
      const pulseRes = service.calculateDefaultBehavior(
        wardenInRange,
        createContext({
          currentTarget: player,
          entities: [wardenInRange, player]
        })
      );
      expect(pulseRes.entity.pulseTriggered).toBe(true);
    });

    /**
     * WHY: Predictive lead-aim must scale monotonically across Tiers I-IV (0.25, 0.40, 0.55, 0.70),
     * match the quadratic intercept formula, and produce 0 angular offset for stationary targets.
     */
    it('should scale predictive lead-aim monotonically across Tiers I-IV and aim directly at stationary targets', () => {
      const shooterPos = { x: 400, y: 100 };
      const targetPos = { x: 400, y: 400 };
      const movingVel = { x: 200, y: 0 };

      const ratios = [0.25, 0.4, 0.55, 0.7];
      const aimXValues = ratios.map((ratio) => {
        const shooter = createMockEntity({
          id: `e-tier-${ratio}`,
          type: 'ENEMY',
          archetype: 'GUARDIAN_UNIT',
          state: 'SHOOTING',
          position: shooterPos,
          retaliationTimer: 3.0,
          stats: { ...createMockEntity().stats, leadAimRatio: ratio }
        });
        const movingTarget = createMockEntity({
          id: 'p-move',
          type: 'PLAYER',
          position: targetPos,
          velocity: movingVel
        });
        const res = service.calculateDefaultBehavior(
          shooter,
          createContext({
            currentTarget: movingTarget,
            entities: [shooter, movingTarget]
          })
        );
        const projVel = res.spawnedProjectiles![0].velocity;
        const expectedDir = calculatePredictiveAimDirection(
          shooterPos,
          targetPos,
          movingVel,
          COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED,
          ratio
        );
        expect(projVel.x / COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED).toBeCloseTo(expectedDir.x, 5);
        expect(projVel.y / COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED).toBeCloseTo(expectedDir.y, 5);
        return projVel.x;
      });

      expect(aimXValues[0]).toBeGreaterThan(0);
      expect(aimXValues[1]).toBeGreaterThan(aimXValues[0]);
      expect(aimXValues[2]).toBeGreaterThan(aimXValues[1]);
      expect(aimXValues[3]).toBeGreaterThan(aimXValues[2]);

      // Stationary target produces zero horizontal lead offset
      const stationaryDir = calculatePredictiveAimDirection(
        shooterPos,
        targetPos,
        { x: 0, y: 0 },
        COMBAT_CONFIG.PHYSICS.PROJECTILE_SPEED,
        0.7
      );
      expect(stationaryDir.x).toBeCloseTo(0, 5);
      expect(stationaryDir.y).toBeCloseTo(1, 5);
    });
  });
  describe('EMP Warden Arc Lash targeting', () => {
    const lashCfg = COMBAT_CONFIG.ARCHETYPE_AI.EMP_WARDEN;
    const LASH_COOLDOWN = 1.3; // Tier II fire rate

    const createWarden = (overrides: Partial<CombatEntity> = {}): CombatEntity =>
      createMockEntity({
        id: 'e-warden',
        type: 'ENEMY',
        archetype: 'EMP_WARDEN',
        state: 'SHOOTING',
        position: { x: 400, y: 400 },
        retaliationTimer: 0,
        arcLashTimer: LASH_COOLDOWN,
        stats: {
          ...createMockEntity().stats,
          aoeRadius: 150,
          pulseCooldownSeconds: 4.0,
          arcLashDamage: 10,
          fireCooldownSeconds: LASH_COOLDOWN
        },
        ...overrides
      });

    const createDrone = (id: string, x: number, y: number, overrides: Partial<CombatEntity> = {}) =>
      createMockEntity({ id, type: 'PLAYER', position: { x, y }, ...overrides });

    const runWarden = (warden: CombatEntity, drones: CombatEntity[]) =>
      service.calculateDefaultBehavior(
        warden,
        createContext({ currentTarget: drones[0] ?? null, entities: [warden, ...drones] })
      ).entity;

    beforeEach(() => {
      sensorServiceMock.checkLineOfSight.mockReturnValue(true);
    });

    /**
     * WHY: The lash exists so a lone Warden is a threat. Once its 1.0s cooldown has elapsed it must
     * mark the nearest drone in range and restart the cooldown, or it never deals hull damage.
     */
    it('should mark the nearest in-range drone and reset the lash timer when the cooldown has elapsed', () => {
      const far = createDrone('p-far', 400, 520); // 120u
      const near = createDrone('p-near', 480, 400); // 80u
      const result = runWarden(createWarden(), [far, near]);
      expect(result.arcLashTargetId).toBe('p-near');
      expect(result.arcLashTimer).toBe(0);
    });

    /**
     * WHY: The tier fire rate is the lash cooldown, which sets its DPS per tier. Firing one tick
     * early would let frame-rate jitter inflate that DPS.
     */
    it('should not mark a target before the cooldown has elapsed', () => {
      const warden = createWarden({ arcLashTimer: LASH_COOLDOWN - 1e-6 });
      const result = runWarden(warden, [createDrone('p-near', 480, 400)]);
      expect(result.arcLashTargetId).toBeUndefined();
      expect(result.arcLashTimer).toBe(LASH_COOLDOWN - 1e-6);
    });

    /**
     * WHY: Range 130 is the counterplay line for hit-and-run builds. A drone at exactly 130u is in;
     * one just outside must be safe, and the lash must hold (timer not reset) so it fires on re-entry.
     */
    it('should include a drone at exactly the lash range and ignore one just outside it', () => {
      const edge = runWarden(createWarden(), [createDrone('p-edge', 400 + lashCfg.arcLashRange, 400)]);
      expect(edge.arcLashTargetId).toBe('p-edge');

      const outside = runWarden(createWarden(), [
        createDrone('p-out', 400 + lashCfg.arcLashRange + 0.01, 400)
      ]);
      expect(outside.arcLashTargetId).toBeUndefined();
      expect(outside.arcLashTimer).toBe(LASH_COOLDOWN);
    });

    /**
     * WHY: Breaking LOS with cover is documented counterplay. A blocked nearer drone must be skipped
     * in favour of a visible one, not shielded from damage while the visible drone is ignored.
     */
    it('should skip drones without line of sight and pick the nearest visible one', () => {
      const hidden = createDrone('p-hidden', 450, 400);
      const visible = createDrone('p-visible', 400, 510);
      sensorServiceMock.checkLineOfSight.mockImplementation(
        (_entity: CombatEntity, point: { x: number; y: number }) => point.x !== 450
      );
      const result = runWarden(createWarden(), [hidden, visible]);
      expect(result.arcLashTargetId).toBe('p-visible');
    });

    /**
     * WHY: Dead and withdrawn drones are out of the fight. Lashing them would waste the cooldown
     * and could double-count kills or damage telemetry.
     */
    it('should ignore dead, withdrawn, and hostile entities', () => {
      const dead = createDrone('p-dead', 410, 400, {
        stats: { ...createMockEntity().stats, hp: 0 }
      });
      const withdrawn = createDrone('p-gone', 420, 400, { state: 'WITHDRAWN' });
      const ally = createMockEntity({ id: 'e-ally', type: 'ENEMY', position: { x: 405, y: 400 } });
      const result = runWarden(createWarden(), [dead, withdrawn, ally]);
      expect(result.arcLashTargetId).toBeUndefined();
    });

    /**
     * WHY: The lash and the pulse run on separate timers. A ready pulse must not consume or block the
     * lash, because the same-tick combo (stun then lash at 2x) is the design intent.
     */
    it('should mark a lash target on the same tick the pulse triggers', () => {
      const warden = createWarden({ retaliationTimer: 4.0 });
      const result = runWarden(warden, [createDrone('p-near', 480, 400)]);
      expect(result.pulseTriggered).toBe(true);
      expect(result.arcLashTargetId).toBe('p-near');
    });

    /**
     * WHY: Tier scaling is what keeps a Tier I Warden beatable for a starter kit. The lash cooldown
     * must be the entity's tier fire rate (2.0s Tier I .. 0.5s Tier IV), falling back to the base
     * FIRE_RATE for entities built without tier stats.
     */
    it('should use the tier fire rate as the lash cooldown with a FIRE_RATE fallback', () => {
      const tierOne = createWarden({ arcLashTimer: 1.9 });
      tierOne.stats = { ...tierOne.stats, fireCooldownSeconds: 2.0 };
      expect(runWarden(tierOne, [createDrone('p-near', 480, 400)]).arcLashTargetId).toBeUndefined();

      const tierFour = createWarden({ arcLashTimer: 0.5 });
      tierFour.stats = { ...tierFour.stats, fireCooldownSeconds: 0.5 };
      expect(runWarden(tierFour, [createDrone('p-near', 480, 400)]).arcLashTargetId).toBe('p-near');

      const untiered = createWarden({ arcLashTimer: COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE });
      untiered.stats = { ...untiered.stats, fireCooldownSeconds: undefined };
      expect(service.getArcLashCooldownSeconds(untiered)).toBe(COMBAT_CONFIG.AI_TIMINGS.FIRE_RATE);
      expect(runWarden(untiered, [createDrone('p-near', 480, 400)]).arcLashTargetId).toBe('p-near');
    });

    /**
     * WHY: Only the Warden carries the Arc Lash. Other archetypes must never mark lash targets,
     * even if a stale timer value is present on the entity.
     */
    it('should never mark a lash target for non-Warden archetypes', () => {
      const guardian = createWarden({ archetype: 'GUARDIAN_UNIT', retaliationTimer: 0 });
      const result = runWarden(guardian, [createDrone('p-near', 480, 400)]);
      expect(result.arcLashTargetId).toBeUndefined();
    });
  });
});
