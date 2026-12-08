import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity } from '../models/combat-model';
import { MovementPhysicsService } from './movement-physics.service';
import { SteeringService } from './steering.service';

describe('SteeringService (16-Direction Context Steering)', () => {
  let steeringService: SteeringService;
  let physicsService: MovementPhysicsService;

  const createEntity = (id: string, overrides: Partial<CombatEntity> = {}): CombatEntity => ({
    id,
    name: `Unit-${id}`,
    type: 'PLAYER',
    position: { x: 400, y: 400 },
    z: 0,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    radius: 12,
    color: '#06b6d4',
    state: 'PURSUING',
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
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0,
      critMultiplier: 1.5
    },
    ...overrides
  });

  beforeEach(() => {
    TestBed.configureTestingModule({});
    steeringService = TestBed.inject(SteeringService);
    physicsService = TestBed.inject(MovementPhysicsService);
  });

  /**
   * WHY: Open-space movement must preserve exact continuous desired direction without 16-slot quantization drift,
   * while disabled states or zero desiredVelocity must return exact zero.
   */
  it('should preserve continuous desired direction in open space and zero out disabled states', () => {
    const entity = createEntity('p-open');
    const desired = { x: Math.cos(0.37) * 200, y: Math.sin(0.37) * 200 };

    const result = steeringService.calculateFinalVelocity(entity, desired, [], [entity]);
    expect(result.x).toBeCloseTo(desired.x, 5);
    expect(result.y).toBeCloseTo(desired.y, 5);

    expect(steeringService.calculateFinalVelocity(entity, { x: 0, y: 0 }, [], [])).toEqual({
      x: 0,
      y: 0
    });
    for (const state of ['REBOOTING', 'STUNNED', 'WITHDRAWN'] as const) {
      const disabled = createEntity('p-dis', { state });
      expect(steeringService.calculateFinalVelocity(disabled, desired, [], [])).toEqual({
        x: 0,
        y: 0
      });
    }
  });

  /**
   * WHY: Head-on obstacles must populate forward danger slots and steer around cover deterministically
   * via entity handedness, producing bit-for-bit identical results across repeated evaluations.
   */
  it('should carve deterministically around head-on AABB obstacles using 16-direction danger map', () => {
    const entity = createEntity('drone-alpha', {
      position: { x: 260, y: 330 },
      velocity: { x: 180, y: 0 }
    });
    const blocker: AABB = { id: 'wall-1', x: 300, y: 280, width: 80, height: 100, zHeight: 50 };
    const desired = { x: 230, y: 0 };

    const mapA = steeringService.evaluateContextMap(entity, desired, [blocker], [entity]);
    const mapB = steeringService.evaluateContextMap(entity, desired, [blocker], [entity]);

    expect(mapA.directions).toHaveLength(16);
    expect(mapA.danger[0]).toBeGreaterThan(0.3);
    expect(mapA.selectedDirection).toEqual(mapB.selectedDirection);
    expect(Math.abs(mapA.selectedDirection.y)).toBeGreaterThan(0.2);

    const finalVel = steeringService.calculateFinalVelocity(entity, desired, [blocker], [entity]);
    expect(Math.hypot(finalVel.x, finalVel.y)).toBeCloseTo(230, 3);
  });

  /**
   * WHY: An entity pressed inside an obstacle's expanded clearance margin must push outward along
   * the surface normal rather than getting trapped by negative raycast distances.
   */
  it('should steer outward when inside an obstacle expanded clearance zone', () => {
    const obstacle: AABB = { id: 'wall-2', x: 300, y: 300, width: 100, height: 100, zHeight: 50 };
    // Inside expanded margin (x=295 is within radius 12 + margin 2 = 14 of x=300)
    const pressed = createEntity('drone-pressed', { position: { x: 295, y: 350 } });
    const desiredIntoWall = { x: 200, y: 0 };

    const map = steeringService.evaluateContextMap(pressed, desiredIntoWall, [obstacle], [pressed]);
    expect(map.danger[0]).toBeCloseTo(COMBAT_CONFIG.CONTEXT_STEERING.OBSTACLE_DANGER_WEIGHT, 5);
    expect(map.selectedDirection.x).toBeLessThanOrEqual(0.2);
  });

  /**
   * WHY: Arena walls repel normal movement within WALL_DANGER_MARGIN, but FLEEING drones must
   * suppress wall danger so they can reach <= 30u edge extraction (core_mechanics.md Sec 8.9).
   */
  it('should apply arena wall danger normally but suppress it during FLEEING', () => {
    const nearLeftWall = createEntity('drone-wall', {
      position: { x: 22, y: 400 },
      state: 'PURSUING'
    });
    const desiredLeft = { x: -230, y: 0 };

    const normalMap = steeringService.evaluateContextMap(nearLeftWall, desiredLeft, [], [nearLeftWall]);
    // Slot 8 points straight left (-1, 0)
    expect(normalMap.danger[8]).toBeGreaterThan(0.4);
    expect(normalMap.selectedDirection.x).toBeGreaterThan(-0.7);

    const fleeing = createEntity('drone-wall', {
      position: { x: 22, y: 400 },
      state: 'FLEEING'
    });
    const fleeDesired = { x: -230 * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT, y: 0 };
    const fleeMap = steeringService.evaluateContextMap(fleeing, fleeDesired, [], [fleeing]);
    expect(fleeMap.danger[8]).toBe(0);
    expect(fleeMap.selectedDirection.x).toBeCloseTo(-1, 5);

    const fleeVel = steeringService.calculateFinalVelocity(fleeing, fleeDesired, [], [fleeing]);
    expect(fleeVel.x).toBeCloseTo(-230 * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT, 3);
  });

  /**
   * WHY: 2 to 5 drones pursuing the same target must fan out into separate flanking lanes
   * instead of stacking on one point, while ignoring dead/WITHDRAWN allies and enemy units.
   */
  it('should fan out 2-drone and 5-drone squads into distinct flanking lanes', () => {
    const desiredUp = { x: 0, y: -230 };

    // 2-drone separation
    const leftDrone = createEntity('bay-1', { position: { x: 390, y: 500 } });
    const rightDrone = createEntity('bay-2', { position: { x: 410, y: 500 } });
    const velLeft = steeringService.calculateFinalVelocity(
      leftDrone,
      desiredUp,
      [],
      [leftDrone, rightDrone]
    );
    const velRight = steeringService.calculateFinalVelocity(
      rightDrone,
      desiredUp,
      [],
      [leftDrone, rightDrone]
    );
    expect(velLeft.x).toBeLessThan(-20);
    expect(velRight.x).toBeGreaterThan(20);

    // 5-drone tight cluster produces distinct steering angles
    const squad5: CombatEntity[] = [
      createEntity('b1', { position: { x: 400, y: 500 } }),
      createEntity('b2', { position: { x: 382, y: 510 } }),
      createEntity('b3', { position: { x: 418, y: 510 } }),
      createEntity('b4', { position: { x: 388, y: 528 } }),
      createEntity('b5', { position: { x: 412, y: 528 } })
    ];
    const angles = squad5.map((drone) => {
      const vel = steeringService.calculateFinalVelocity(drone, desiredUp, [], squad5);
      return Math.round(Math.atan2(vel.y, vel.x) * 100);
    });
    expect(new Set(angles).size).toBeGreaterThanOrEqual(4);

    // Dead, WITHDRAWN, and ENEMY entities must not trigger player ally separation
    const withdrawnAlly = createEntity('b-out', {
      position: { x: 405, y: 500 },
      state: 'WITHDRAWN'
    });
    const enemy = createEntity('e1', {
      type: 'ENEMY',
      position: { x: 405, y: 500 }
    });
    const soloMap = steeringService.evaluateContextMap(
      leftDrone,
      desiredUp,
      [],
      [leftDrone, withdrawnAlly, enemy]
    );
    expect(Math.max(...soloMap.danger)).toBe(0);
  });

  /**
   * WHY: Kiting/strafing Zenith enemies in SHOOTING must keep their target-tracking rotation
   * instead of snapping rotation backward along their retreat velocity and losing FOV lock.
   */
  it('should preserve target-tracking rotation for ENEMY units in SHOOTING during kinematics', () => {
    const enemy = createEntity('e-kite', {
      type: 'ENEMY',
      state: 'SHOOTING',
      position: { x: 400, y: 200 },
      rotation: Math.PI / 2, // Facing +Y toward player
      velocity: { x: 0, y: 0 }
    });
    const kiteVelocity = { x: 0, y: -150 }; // Retreating -Y

    const updated = physicsService.applyKinematics(enemy, kiteVelocity, kiteVelocity, 0.1);
    expect(updated.velocity.y).toBeLessThan(0);
    expect(updated.rotation).toBeCloseTo(Math.PI / 2, 5);
  });

  /**
   * WHY: core_mechanics.md Sec 8.4 specifies quadratic obstacle danger falloff with
   * OBSTACLE_CLEARANCE_MARGIN = 2 and lexicographical ID tie-breaking when dist === 0
   * so overlapping allies always separate in opposite directions.
   */
  it('should use quadratic obstacle falloff and separate coincident allies in opposite directions', () => {
    const obstacle: AABB = { id: 'wall-q', x: 300, y: 280, width: 80, height: 100, zHeight: 50 };
    // Expanded left face is at 300 - (12 + 2) = 286; standing at x = 236 gives hit distance 50.
    // With velocity = 0, lookahead = 48 -> out of range; with speed 100, lookahead = 48 + 45 = 93.
    const drone = createEntity('drone-quad', {
      position: { x: 236, y: 330 },
      velocity: { x: 100, y: 0 }
    });
    const map = steeringService.evaluateContextMap(drone, { x: 200, y: 0 }, [obstacle], [drone]);
    const expectedProximity = 1 - 50 / (48 + 100 * 0.45);
    expect(map.danger[0]).toBeCloseTo(expectedProximity * expectedProximity, 5);

    // Coincident allies must split in opposite X directions regardless of handedness
    const allyA = createEntity('ally-a', { position: { x: 400, y: 400 } });
    const allyB = createEntity('ally-b', { position: { x: 400, y: 400 } });
    const velA = steeringService.calculateFinalVelocity(allyA, { x: 0, y: -200 }, [], [allyA, allyB]);
    const velB = steeringService.calculateFinalVelocity(allyB, { x: 0, y: -200 }, [], [allyA, allyB]);
    expect(velA.x * velB.x).toBeLessThan(0);
  });
});
