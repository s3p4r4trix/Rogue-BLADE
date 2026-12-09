import { describe, it, expect } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Vector2D } from '../models/combat-model';
import {
  getEntityHandedness,
  getHeadingClearance,
  resolveCircleObstacles,
  resolveCorneredBreakout,
  sweepCircleAgainstObstacles
} from './navigation.utils';

/** Thin 60-unit monolith matching the arena's `wall-1` footprint. */
const THIN_WALL: AABB = { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 };
const DRONE_RADIUS = 12;
const BOUNCE_DAMPING = COMBAT_CONFIG.PHYSICS.OBSTACLE_BOUNCE_DAMPING;

/**
 * Returns the distance from a point to the closest point of an AABB (0 when inside), so assertions
 * can prove an entity's circle never overlaps solid cover.
 */
function distanceToBox(point: Vector2D, box: AABB): number {
  const closestX = Math.min(Math.max(point.x, box.x), box.x + box.width);
  const closestY = Math.min(Math.max(point.y, box.y), box.y + box.height);
  return Math.hypot(point.x - closestX, point.y - closestY);
}

describe('sweepCircleAgainstObstacles (continuous Circle-vs-AABB)', () => {
  /**
   * WHY: The sweep is the foundation of tunneling prevention. A drone flying straight down onto the
   * top face must report first contact exactly when its circle touches the face (center at
   * `top - radius`), with an upward surface normal, or wall-sliding would start from a wrong spot.
   */
  it('reports the exact face contact time and outward normal for a head-on approach', () => {
    const start = { x: 400, y: 250 };
    const end = { x: 400, y: 330 };

    const hit = sweepCircleAgainstObstacles(start, end, DRONE_RADIUS, 0, [THIN_WALL]);

    expect(hit).not.toBeNull();
    // Contact when center reaches y = 300 - 12 = 288 -> t = 38 / 80
    expect(hit!.time).toBeCloseTo(38 / 80, 10);
    expect(hit!.normal.x).toBeCloseTo(0, 10);
    expect(hit!.normal.y).toBeCloseTo(-1, 10);
  });

  /**
   * WHY: The Minkowski sum of a box and a circle has rounded corners. Treating the expanded box as
   * square would stop drones that visibly miss a corner by a few units, creating invisible walls.
   * A path that clears the rounded corner must register no contact.
   */
  it('lets a path pass the rounded corner region without a phantom contact', () => {
    // Corner at (300, 300). Diagonal x + y = 580 cuts through the square-expanded corner cell
    // ([288, 300] x [288, 300]) but stays ~14.14 units from the corner (> radius 12).
    const start = { x: 260, y: 320 };
    const end = { x: 320, y: 260 };
    const minimumDistanceToCorner = distanceToSegment({ x: 300, y: 300 }, start, end);
    expect(minimumDistanceToCorner).toBeGreaterThan(DRONE_RADIUS);

    const hit = sweepCircleAgainstObstacles(start, end, DRONE_RADIUS, 0, [THIN_WALL]);

    expect(hit).toBeNull();
  });

  /**
   * WHY: A path that clips a rounded corner must contact the corner arc, with a normal pointing from
   * the corner to the circle center, so sliding deflects the drone around cover naturally.
   */
  it('contacts the rounded corner arc with a radial normal', () => {
    const start = { x: 250, y: 295 };
    const end = { x: 350, y: 295 };

    const hit = sweepCircleAgainstObstacles(start, end, DRONE_RADIUS, 0, [THIN_WALL]);

    expect(hit).not.toBeNull();
    const contactPoint = {
      x: start.x + (end.x - start.x) * hit!.time,
      y: start.y + (end.y - start.y) * hit!.time
    };
    expect(Math.hypot(contactPoint.x - 300, contactPoint.y - 300)).toBeCloseTo(DRONE_RADIUS, 6);
    expect(Math.hypot(hit!.normal.x, hit!.normal.y)).toBeCloseTo(1, 10);
    expect(hit!.normal.x).toBeLessThan(0);
    expect(hit!.normal.y).toBeLessThan(0);
  });

  /**
   * WHY: Entities flying above cover height (z >= zHeight) must glide over it, matching the existing
   * discrete resolver and the LOS rule in core_mechanics.md Section 8.5.
   */
  it('ignores obstacles lower than the entity altitude', () => {
    const hit = sweepCircleAgainstObstacles(
      { x: 400, y: 250 },
      { x: 400, y: 420 },
      DRONE_RADIUS,
      THIN_WALL.zHeight,
      [THIN_WALL]
    );

    expect(hit).toBeNull();
  });

  /**
   * WHY: A drone resting exactly against a face and sliding parallel to it must not be stopped by a
   * grazing contact on the face edge, or wall-sliding would stall at every face boundary.
   */
  it('does not report a grazing contact while sliding parallel along a face', () => {
    const start = { x: 320, y: 300 - DRONE_RADIUS };
    const end = { x: 480, y: 300 - DRONE_RADIUS };

    const hit = sweepCircleAgainstObstacles(start, end, DRONE_RADIUS, 0, [THIN_WALL]);

    expect(hit).toBeNull();
  });

  /**
   * WHY: Zero displacement (REBOOTING or paused entities) must not divide by zero and produce NaN.
   */
  it('returns null for a zero-length sweep', () => {
    const start = { x: 288, y: 288 };

    expect(sweepCircleAgainstObstacles(start, start, DRONE_RADIUS, 0, [THIN_WALL])).toBeNull();
  });

  /**
   * WHY: Entities already overlapping cover (spawn overlap, separation push) are the discrete
   * resolver's job; the sweep must skip them instead of pinning them inside the obstacle.
   */
  it('skips obstacles the circle already overlaps at the start of the sweep', () => {
    const start = { x: 400, y: 330 };
    const end = { x: 400, y: 420 };

    expect(sweepCircleAgainstObstacles(start, end, DRONE_RADIUS, 0, [THIN_WALL])).toBeNull();
  });

  /**
   * WHY: With several obstacles on the path the earliest contact must win, otherwise the drone
   * would be placed behind the first wall.
   */
  it('returns the earliest contact across multiple obstacles', () => {
    const farWall: AABB = { id: 'far', x: 300, y: 500, width: 200, height: 60, zHeight: 50 };

    const hit = sweepCircleAgainstObstacles(
      { x: 400, y: 600 },
      { x: 400, y: 100 },
      DRONE_RADIUS,
      0,
      [THIN_WALL, farWall]
    );

    expect(hit).not.toBeNull();
    // Far wall bottom face at y = 560 -> contact at y = 572 -> t = 28 / 500
    expect(hit!.time).toBeCloseTo(28 / 500, 10);
    expect(hit!.normal.y).toBeCloseTo(1, 10);
  });
});

describe('resolveCircleObstacles (swept + discrete resolution)', () => {
  /**
   * WHY: Kinetic slams damage Destructible Cover by the inward normal speed at contact (Section
   * 8.16.10). The sweep must report which box was hit and that speed measured before the bounce,
   * or a head-on 900 u/s ram would be scored at the damped 180 u/s rebound.
   */
  it('reports a head-on swept contact with the obstacle id and pre-bounce normal speed', () => {
    const previousPosition = { x: 400, y: 300 - DRONE_RADIUS - 5 };
    const resolved = resolveCircleObstacles(
      { x: 400, y: previousPosition.y + 45 },
      { x: 0, y: 900 },
      DRONE_RADIUS,
      0,
      [THIN_WALL],
      previousPosition
    );

    expect(resolved.impacts).toEqual([{ obstacleId: 'wall-1', normalSpeed: 900 }]);
  });

  /**
   * WHY: A shallow approach must report only its inward component, so a drone carving past cover at
   * full speed is not scored as a full-speed slam.
   */
  it('reports only the inward normal component for an angled approach', () => {
    const resolved = resolveCircleObstacles(
      { x: 390, y: 300 },
      { x: 800, y: 400 },
      DRONE_RADIUS,
      0,
      [THIN_WALL],
      { x: 350, y: 280 }
    );

    expect(resolved.impacts).toHaveLength(1);
    expect(resolved.impacts[0].normalSpeed).toBeCloseTo(400, 6);
  });

  /**
   * WHY: Discrete depenetration (spawn overlap, separation pushes) is not an impact. Without a
   * previous position there is no sweep, so no cover damage can come from position corrections.
   */
  it('reports no impacts in discrete-only mode or for open-space movement', () => {
    const discreteOnly = resolveCircleObstacles({ x: 400, y: 295 }, { x: 0, y: 900 }, DRONE_RADIUS, 0, [THIN_WALL]);
    const openSpace = resolveCircleObstacles({ x: 100, y: 110 }, { x: 0, y: 200 }, DRONE_RADIUS, 0, [THIN_WALL], { x: 100, y: 100 });

    expect(discreteOnly.impacts).toEqual([]);
    expect(openSpace.impacts).toEqual([]);
  });

  /**
   * WHY: Regression for the tunneling bug. A 900 u/s Gambit burst at the 0.05s frame clamp moves
   * 45 units per tick. Discrete-only resolution placed the center past the middle of a 60-unit
   * wall and popped it out the FAR side. With the previous position the sweep must stop the drone
   * on the near face.
   */
  it('stops a high-speed drone on the near face instead of tunneling through a thin wall', () => {
    const previousPosition = { x: 400, y: 300 - DRONE_RADIUS };
    const velocity = { x: 0, y: 900 };
    const integratedPosition = { x: 400, y: previousPosition.y + velocity.y * 0.05 };

    const resolved = resolveCircleObstacles(
      integratedPosition,
      velocity,
      DRONE_RADIUS,
      0,
      [THIN_WALL],
      previousPosition
    );

    expect(resolved.position.y).toBeLessThanOrEqual(300 - DRONE_RADIUS + 1e-6);
    expect(distanceToBox(resolved.position, THIN_WALL)).toBeGreaterThanOrEqual(DRONE_RADIUS - 1e-6);
    // Perpendicular velocity bounced with Section 8.4 damping
    expect(resolved.velocity.y).toBeCloseTo(-900 * BOUNCE_DAMPING, 6);
  });

  /**
   * WHY: Documents the legacy failure mode the sweep fixes. Without the previous position the
   * discrete resolver alone ejects the same 45-unit step out of the far side, so callers that
   * integrate movement must always pass the pre-step position.
   */
  it('documents that discrete-only resolution ejects deep penetrations through the far side', () => {
    const resolved = resolveCircleObstacles(
      { x: 400, y: 300 - DRONE_RADIUS + 45 },
      { x: 0, y: 900 },
      DRONE_RADIUS,
      0,
      [THIN_WALL]
    );

    expect(resolved.position.y).toBeGreaterThan(THIN_WALL.y + THIN_WALL.height);
  });

  /**
   * WHY: Even a single tick that would skip the whole wall (start above, end fully below) must be
   * caught. Purely discrete checks see no overlap at either endpoint and let the drone teleport.
   */
  it('catches a step that would jump completely over a wall in one tick', () => {
    const previousPosition = { x: 400, y: 270 };
    const integratedPosition = { x: 400, y: 400 };

    const resolved = resolveCircleObstacles(
      integratedPosition,
      { x: 0, y: 2600 },
      DRONE_RADIUS,
      0,
      [THIN_WALL],
      previousPosition
    );

    expect(resolved.position.y).toBeCloseTo(300 - DRONE_RADIUS, 2);
  });

  /**
   * WHY: Wall-sliding. A drone hitting cover at a shallow angle must keep its tangential
   * displacement along the face instead of stopping dead, so pursuit arcs flow around cover.
   */
  it('slides the remaining tangential displacement along the face after contact', () => {
    const previousPosition = { x: 350, y: 280 };
    const integratedPosition = { x: 390, y: 300 };

    const resolved = resolveCircleObstacles(
      integratedPosition,
      { x: 800, y: 400 },
      DRONE_RADIUS,
      0,
      [THIN_WALL],
      previousPosition
    );

    expect(resolved.position.y).toBeCloseTo(300 - DRONE_RADIUS, 2);
    expect(resolved.position.x).toBeCloseTo(390, 2);
    // Tangential velocity preserved, perpendicular component bounced
    expect(resolved.velocity.x).toBeCloseTo(800, 6);
    expect(resolved.velocity.y).toBeCloseTo(-400 * BOUNCE_DAMPING, 6);
  });

  /**
   * WHY: Sliding into an inside corner formed by two touching obstacles must stop at both faces,
   * never pushing the drone into either box (multi-contact resolution).
   */
  it('settles outside both boxes when sliding into an inside corner', () => {
    const floorWall: AABB = { id: 'floor', x: 100, y: 300, width: 200, height: 60, zHeight: 50 };
    const sideWall: AABB = { id: 'side', x: 300, y: 150, width: 60, height: 210, zHeight: 50 };

    const resolved = resolveCircleObstacles(
      { x: 330, y: 320 },
      { x: 600, y: 600 },
      DRONE_RADIUS,
      0,
      [floorWall, sideWall],
      { x: 250, y: 240 }
    );

    expect(distanceToBox(resolved.position, floorWall)).toBeGreaterThanOrEqual(DRONE_RADIUS - 1e-6);
    expect(distanceToBox(resolved.position, sideWall)).toBeGreaterThanOrEqual(DRONE_RADIUS - 1e-6);
    expect(Number.isFinite(resolved.position.x)).toBe(true);
    expect(Number.isFinite(resolved.position.y)).toBe(true);
  });

  /**
   * WHY: Fuzz guard. Thousands of random high-speed steps around every arena monolith at the
   * 0.05s clamp must never leave a circle overlapping cover or produce NaN.
   */
  it('never leaves a circle inside cover across randomized high-speed steps', () => {
    const arenaObstacles: AABB[] = [
      THIN_WALL,
      { id: 'wall-2', x: 150, y: 500, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-3', x: 550, y: 150, width: 80, height: 120, zHeight: 50 },
      { id: 'wall-4', x: 400, y: 600, width: 120, height: 60, zHeight: 50 }
    ];
    let seedState = 1234567;
    const random = (): number => {
      seedState = (1664525 * seedState + 1013904223) >>> 0;
      return seedState / 0x100000000;
    };

    let position = { x: 100, y: 100 };
    let violations = 0;
    for (let step = 0; step < 5000; step++) {
      const heading = random() * Math.PI * 2;
      const speed = 300 + random() * 1200;
      const velocity = { x: Math.cos(heading) * speed, y: Math.sin(heading) * speed };
      const integrated = { x: position.x + velocity.x * 0.05, y: position.y + velocity.y * 0.05 };

      const resolved = resolveCircleObstacles(
        integrated,
        velocity,
        DRONE_RADIUS,
        0,
        arenaObstacles,
        position
      );

      for (const obstacle of arenaObstacles) {
        if (distanceToBox(resolved.position, obstacle) < DRONE_RADIUS - 1e-3) violations++;
      }
      expect(Number.isFinite(resolved.position.x) && Number.isFinite(resolved.position.y)).toBe(true);
      position = resolved.position;
    }

    expect(violations).toBe(0);
  });
});

describe('resolveCircleObstacles arena border response (Sec 8.4)', () => {
  const ARENA_SIZE = COMBAT_CONFIG.ARENA_SIZE;

  /**
   * WHY: Regression for the corner-trap bug. The border clamp used to fix only the position, so a
   * hostile shoved into a corner kept its full into-wall velocity. A slow EMP Warden (about 53 u/s²
   * effective acceleration) then needed seconds to cancel a 150 u/s phantom push and stayed glued
   * to the corner. The border must damp the outward component exactly like cover does.
   */
  it('damps the outward velocity on both axes when a unit is clamped into an arena corner', () => {
    const resolved = resolveCircleObstacles(
      { x: -5, y: -8 },
      { x: -150, y: -60 },
      DRONE_RADIUS,
      0,
      [],
      { x: DRONE_RADIUS + 1, y: DRONE_RADIUS + 1 }
    );

    expect(resolved.position).toEqual({ x: DRONE_RADIUS, y: DRONE_RADIUS });
    expect(resolved.velocity.x).toBeCloseTo(150 * BOUNCE_DAMPING, 6);
    expect(resolved.velocity.y).toBeCloseTo(60 * BOUNCE_DAMPING, 6);
  });

  /**
   * WHY: Wall-sliding must survive. Only the component into the edge is a wall impact; the
   * component along the edge is what lets a pinned unit slide out of the corner.
   */
  it('keeps the tangential component when a unit slides along the far edge', () => {
    const resolved = resolveCircleObstacles(
      { x: ARENA_SIZE + 4, y: 400 },
      { x: 90, y: -120 },
      DRONE_RADIUS,
      0,
      [],
      { x: ARENA_SIZE - DRONE_RADIUS, y: 404 }
    );

    expect(resolved.position.x).toBe(ARENA_SIZE - DRONE_RADIUS);
    expect(resolved.velocity.x).toBeCloseTo(-90 * BOUNCE_DAMPING, 6);
    expect(resolved.velocity.y).toBe(-120);
  });

  /**
   * WHY: A unit resting on the edge that already moves inward must not be bounced again, or it
   * would be flipped back toward the wall on the very tick it tries to leave.
   */
  it('leaves inward velocity untouched for a unit resting on the edge', () => {
    const resolved = resolveCircleObstacles(
      { x: DRONE_RADIUS, y: DRONE_RADIUS },
      { x: 40, y: 0 },
      DRONE_RADIUS,
      0,
      []
    );

    expect(resolved.velocity).toEqual({ x: 40, y: 0 });
  });
});

describe('getHeadingClearance (Sec 8.15.4)', () => {
  const ARENA_SIZE = COMBAT_CONFIG.ARENA_SIZE;
  const TALL_BOX: AABB = { id: 'box', x: 300, y: 380, width: 40, height: 40, zHeight: 60 };

  /**
   * WHY: Clearance is free travel for the whole body, so the arena edge must be inset by the radius.
   * Otherwise a unit would think it has room it can never use and never trigger the breakout.
   */
  it('measures the distance to the radius-inset arena edge', () => {
    expect(getHeadingClearance({ x: 100, y: 400 }, { x: -1, y: 0 }, 15, 0, [])).toBeCloseTo(85, 6);
    expect(getHeadingClearance({ x: 100, y: 400 }, { x: 0, y: 1 }, 15, 0, [])).toBeCloseTo(
      ARENA_SIZE - 15 - 400,
      6
    );
  });

  /**
   * WHY: A unit already pressed into the edge has zero room toward it. This is the exact pinned
   * state the bug produced, so it must read as 0, not as a negative or infinite value.
   */
  it('returns 0 toward an edge the unit already touches, and for a center outside the inset arena', () => {
    expect(getHeadingClearance({ x: 15, y: 15 }, { x: -Math.SQRT1_2, y: -Math.SQRT1_2 }, 15, 0, [])).toBe(0);
    expect(getHeadingClearance({ x: 3, y: 400 }, { x: 1, y: 0 }, 15, 0, [])).toBe(0);
  });

  /**
   * WHY: Concave cover pockets trap units just like arena corners, so blocking cover must count,
   * expanded by the radius so the clearance stops where the circle touches the face.
   */
  it('stops at cover expanded by the radius', () => {
    expect(getHeadingClearance({ x: 200, y: 400 }, { x: 1, y: 0 }, 10, 0, [TALL_BOX])).toBeCloseTo(90, 6);
  });

  /**
   * WHY: Units hovering above low props fly over them (Sec 8.4 height rule), so such props must
   * not shrink the clearance or a hovering unit would break out of open space for no reason.
   */
  it('ignores cover lower than the unit elevation', () => {
    const lowBox: AABB = { ...TALL_BOX, zHeight: 20 };
    expect(getHeadingClearance({ x: 200, y: 400 }, { x: 1, y: 0 }, 10, 25, [lowBox])).toBeCloseTo(
      ARENA_SIZE - 10 - 200,
      6
    );
  });

  /**
   * WHY: A center inside expanded cover (spawn overlap before depenetration) has no free travel.
   */
  it('returns 0 when the center is inside expanded cover', () => {
    expect(getHeadingClearance({ x: 295, y: 400 }, { x: -1, y: 0 }, 10, 0, [TALL_BOX])).toBe(0);
  });
});

describe('resolveCorneredBreakout (Sec 8.15.4)', () => {
  const COMMIT_SECONDS = COMBAT_CONFIG.PHYSICS.CORNERED_BREAKOUT_COMMIT_SECONDS;

  const createHostile = (overrides: Partial<CombatEntity> = {}): CombatEntity =>
    ({
      id: 'hostile-a',
      name: 'Hostile',
      type: 'ENEMY',
      position: { x: 400, y: 400 },
      z: 0,
      velocity: { x: 0, y: 0 },
      rotation: 0,
      radius: 15,
      state: 'SHOOTING',
      stats: { maxSpeed: 160 },
      ...overrides
    }) as unknown as CombatEntity;

  /**
   * WHY: The breakout must be invisible in open space. Archetype movement (Sec 8.10) stays the
   * authority whenever its heading has room, so tuned kite and strafe patterns do not change and
   * no commitment is started.
   */
  it('returns the archetype heading unchanged and uncommitted when it has clearance', () => {
    const desired = { x: -100, y: 30 };
    const result = resolveCorneredBreakout(createHostile(), desired, { x: 500, y: 400 }, [], 5);

    expect(result.desiredVelocity).toBe(desired);
    expect(result.corneredBreakoutUntil).toBeUndefined();
    expect(result.corneredBreakoutSign).toBeUndefined();
  });

  /**
   * WHY: A zero heading (station-keeping) has no direction to correct. Normalizing it would
   * produce NaN and poison the steering pipeline.
   */
  it('passes a zero heading through without NaN', () => {
    const hostile = createHostile({ position: { x: 15, y: 15 } });
    const result = resolveCorneredBreakout(hostile, { x: 0, y: 0 }, { x: 100, y: 100 }, [], 0);

    expect(result.desiredVelocity).toEqual({ x: 0, y: 0 });
  });

  /**
   * WHY: The Phalanx solo back-off is purely radial. Pushed into a corner by a drone on the
   * diagonal, it aimed straight into both walls and stayed pinned forever. The breakout must swap
   * the heading for a strafe tangent at the archetype speed and commit to it.
   */
  it('swaps a heading into an arena corner for a committed strafe tangent at the same speed', () => {
    const hostile = createHostile({ position: { x: 15, y: 15 } });
    const desired = { x: -112 * Math.SQRT1_2, y: -112 * Math.SQRT1_2 };

    const result = resolveCorneredBreakout(hostile, desired, { x: 110, y: 110 }, [], 7);

    const { x, y } = result.desiredVelocity;
    expect(Math.hypot(x, y)).toBeCloseTo(112, 6);
    expect(Math.abs(x * Math.SQRT1_2 + y * Math.SQRT1_2)).toBeLessThan(1e-9);
    expect(result.corneredBreakoutUntil).toBeCloseTo(7 + COMMIT_SECONDS, 9);
    // Both lanes graze a wall at the exact corner, so the tie breaks by handedness.
    expect(result.corneredBreakoutSign).toBe(getEntityHandedness('hostile-a'));
  });

  /**
   * WHY: Along a single wall, the tangent with more room leads out. With the drone to the right
   * of a hostile near the top-left corner, sliding down the left wall has far more room than
   * sliding up into the corner.
   */
  it('picks the tangent with more clearance along a wall', () => {
    const hostile = createHostile({ position: { x: 15, y: 60 } });
    const result = resolveCorneredBreakout(hostile, { x: -120, y: 0 }, { x: 150, y: 60 }, [], 0);

    expect(result.desiredVelocity.x).toBeCloseTo(0, 9);
    expect(result.desiredVelocity.y).toBeCloseTo(120, 9);
    expect(result.corneredBreakoutSign).toBe(1);
  });

  /**
   * WHY: Regression for chatter. After one tick of sliding, the archetype heading regained
   * clearance and the hostile aimed back into the corner, jittering in place for the whole fight.
   * While committed, the side must hold even when the archetype heading has room again, and the
   * tangent must follow the current target direction.
   */
  it('holds the committed side until the window ends, then hands control back', () => {
    const hostile = createHostile({
      position: { x: 300, y: 400 },
      corneredBreakoutUntil: 10,
      corneredBreakoutSign: -1
    });
    const openHeading = { x: -90, y: 0 };

    const committed = resolveCorneredBreakout(hostile, openHeading, { x: 500, y: 400 }, [], 9.5);
    expect(committed.desiredVelocity.x).toBeCloseTo(0, 9);
    expect(committed.desiredVelocity.y).toBeCloseTo(-90, 9);
    expect(committed.corneredBreakoutUntil).toBe(10);

    const released = resolveCorneredBreakout(hostile, openHeading, { x: 500, y: 400 }, [], 10);
    expect(released.desiredVelocity).toBe(openHeading);
    expect(released.corneredBreakoutUntil).toBeUndefined();
  });

  /**
   * WHY: Concave cover pockets (L-walls, crate clusters from Sec 8.16) trap units the same way as
   * arena corners. A back-off heading into the inner corner of an L must also break out.
   */
  it('breaks out of a concave L-wall pocket', () => {
    const armA: AABB = { id: 'a', x: 300, y: 300, width: 120, height: 40, zHeight: 44 };
    const armB: AABB = { id: 'b', x: 300, y: 340, width: 40, height: 100, zHeight: 44 };
    const hostile = createHostile({ position: { x: 360, y: 360 } });
    const desired = { x: -100 * Math.SQRT1_2, y: -100 * Math.SQRT1_2 };

    const result = resolveCorneredBreakout(hostile, desired, { x: 460, y: 460 }, [armA, armB], 0);

    expect(result.desiredVelocity).not.toEqual(desired);
    expect(Math.hypot(result.desiredVelocity.x, result.desiredVelocity.y)).toBeCloseTo(100, 6);
    expect(result.corneredBreakoutSign).toBeDefined();
  });
});

/** Shortest distance from a point to a segment, used to build corner-miss fixtures. */
function distanceToSegment(point: Vector2D, segmentStart: Vector2D, segmentEnd: Vector2D): number {
  const segmentX = segmentEnd.x - segmentStart.x;
  const segmentY = segmentEnd.y - segmentStart.y;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  const projection = Math.max(
    0,
    Math.min(1, ((point.x - segmentStart.x) * segmentX + (point.y - segmentStart.y) * segmentY) / lengthSquared)
  );
  return Math.hypot(
    point.x - (segmentStart.x + segmentX * projection),
    point.y - (segmentStart.y + segmentY * projection)
  );
}
