import { describe, it, expect } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, Vector2D } from '../models/combat-model';
import { resolveCircleObstacles, sweepCircleAgainstObstacles } from './navigation.utils';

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
