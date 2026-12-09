import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Vector2D } from '../models/combat-model';
import { VectorMath } from './vector-math.utils';

/**
 * Clamps a 2D point inside the square combat arena respecting entity padding.
 */
export function clampToArena(point: Vector2D, padding: number): Vector2D {
  return {
    x: VectorMath.clamp(point.x, padding, COMBAT_CONFIG.ARENA_SIZE - padding),
    y: VectorMath.clamp(point.y, padding, COMBAT_CONFIG.ARENA_SIZE - padding)
  };
}

/**
 * Resolves the effective terminal speed cap for an entity (core_mechanics.md Section 4.1).
 * Shared by SteeringService and MovementPhysicsService so emergency FLEEING (1.20x) and active
 * Gambit speed multipliers (e.g. 1.25x Hit & Run, 1.35x Kinetic Ram) are never clamped to 1.0x.
 */
export function resolveEntitySpeedCap(entity: CombatEntity): number {
  if (entity.state === 'FLEEING') {
    return entity.stats.maxSpeed * COMBAT_CONFIG.SWARM.FLEE_SPEED_MULT;
  }

  const activeActionId = entity.activeGambit?.actionId;
  if (activeActionId && (entity.activeGambit?.remainingDuration ?? 0) > 0) {
    const gambitSpeedMult = COMBAT_CONFIG.GAMBIT_ACTIONS[activeActionId]?.speedMult ?? 1.0;
    return entity.stats.maxSpeed * Math.max(1.0, gambitSpeedMult);
  }

  return entity.stats.maxSpeed;
}

/** Earliest swept contact between a moving circle and solid cover (core_mechanics.md Section 8.4). */
export interface SweptObstacleContact {
  /** Normalized time of first contact along the sweep segment, in `[0, 1]`. */
  time: number;
  /** Unit surface normal of the Minkowski boundary at contact, pointing out of the obstacle. */
  normal: Vector2D;
  /** Id of the obstacle that was hit. Empty when the contact was built against a bare box. */
  obstacleId: string;
}

/** A swept contact against one box, before the caller tags it with the obstacle id. */
type BoxContact = Omit<SweptObstacleContact, 'obstacleId'>;

/**
 * One swept contact against cover during a movement step, kept so Kinetic slams can damage
 * Destructible Cover (core_mechanics.md Section 8.16.10).
 */
export interface ObstacleImpact {
  obstacleId: string;
  /** Inward normal speed at contact, `max(0, -velocity . normal)`, before the bounce. */
  normalSpeed: number;
}

/**
 * Finds the earliest time a circle moving from `start` to `end` touches any obstacle taller than
 * its altitude `z` (continuous Circle-vs-AABB, core_mechanics.md Section 8.4).
 *
 * WHY: Discrete overlap checks only see the end of a tick. At the 0.05s frame clamp a 900 u/s Gambit
 * burst moves 45 units, which is more than half of a 60-unit monolith, so minimum-penetration
 * push-out ejected drones and recoiling enemies through the FAR side of cover. Sweeping the center
 * point against the exact Minkowski sum of box and circle (box expanded along X, box expanded
 * along Y, plus one rounded `radius` arc per corner) catches every crossing regardless of speed,
 * without the phantom square corners of a naive expanded-AABB raycast.
 *
 * Obstacles the circle already overlaps at `start` are skipped because the discrete pass owns
 * depenetration; grazing contacts parallel to a face are ignored so wall-sliding never stalls.
 */
export function sweepCircleAgainstObstacles(
  start: Vector2D,
  end: Vector2D,
  radius: number,
  z: number,
  obstacles: AABB[]
): SweptObstacleContact | null {
  const displacement = VectorMath.sub(end, start);
  if (displacement.x === 0 && displacement.y === 0) return null;

  let earliestContact: SweptObstacleContact | null = null;

  for (const obstacle of obstacles) {
    if (z >= (obstacle.zHeight ?? 0)) continue;
    if (circleOverlapsBox(start, radius, obstacle)) continue;

    const contact = sweepPointAgainstRoundedBox(start, displacement, radius, obstacle);
    if (contact && (!earliestContact || contact.time < earliestContact.time)) {
      earliestContact = { ...contact, obstacleId: obstacle.id };
    }
  }

  return earliestContact;
}

/**
 * True when the circle strictly overlaps the box (touching the surface does not count), so an
 * entity resting against cover can still sweep along or away from it.
 */
function circleOverlapsBox(center: Vector2D, radius: number, box: AABB): boolean {
  const closestX = VectorMath.clamp(center.x, box.x, box.x + box.width);
  const closestY = VectorMath.clamp(center.y, box.y, box.y + box.height);
  const offsetX = center.x - closestX;
  const offsetY = center.y - closestY;
  return offsetX * offsetX + offsetY * offsetY < radius * radius;
}

/**
 * Sweeps a point against the rounded box (Minkowski sum of `box` and a circle of `radius`) by
 * testing the 4 flat faces pushed out by `radius` and the 4 corner arcs.
 *
 * WHY: Testing faces and arcs separately is exact and branch-light: a face only counts when the
 * crossing lies strictly within the face span, and every other crossing must go through a corner arc.
 */
function sweepPointAgainstRoundedBox(
  start: Vector2D,
  displacement: Vector2D,
  radius: number,
  box: AABB
): BoxContact | null {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;

  let earliestContact: BoxContact | null = null;
  const keepEarliest = (contact: BoxContact | null): void => {
    if (contact && (!earliestContact || contact.time < earliestContact.time)) {
      earliestContact = contact;
    }
  };

  // Flat faces: X faces span the box's Y extent, Y faces span the box's X extent.
  keepEarliest(sweepPointAgainstFace(start.x, start.y, displacement.x, displacement.y, left - radius, top, bottom, -1, 'x'));
  keepEarliest(sweepPointAgainstFace(start.x, start.y, displacement.x, displacement.y, right + radius, top, bottom, 1, 'x'));
  keepEarliest(sweepPointAgainstFace(start.y, start.x, displacement.y, displacement.x, top - radius, left, right, -1, 'y'));
  keepEarliest(sweepPointAgainstFace(start.y, start.x, displacement.y, displacement.x, bottom + radius, left, right, 1, 'y'));

  // Rounded corners
  for (const corner of [
    { x: left, y: top },
    { x: right, y: top },
    { x: left, y: bottom },
    { x: right, y: bottom }
  ]) {
    keepEarliest(sweepPointAgainstCircle(start, displacement, corner, radius));
  }

  return earliestContact;
}

/**
 * Sweeps a point against one axis-aligned face line `axisCoord = faceCoord`, accepting the hit only
 * when the point travels INTO the obstacle (against `outwardSign`) and crosses strictly inside the
 * face span on the other axis. Generic over the axis so all 4 faces share one implementation.
 */
function sweepPointAgainstFace(
  startAxis: number,
  startCross: number,
  deltaAxis: number,
  deltaCross: number,
  faceCoord: number,
  spanMin: number,
  spanMax: number,
  outwardSign: 1 | -1,
  axis: 'x' | 'y'
): BoxContact | null {
  // Moving inward means moving opposite to the outward normal.
  if (deltaAxis * outwardSign >= 0) return null;
  // Start must be on or outside the face plane.
  if ((startAxis - faceCoord) * outwardSign < 0) return null;

  const time = (faceCoord - startAxis) / deltaAxis;
  if (time < 0 || time > 1) return null;

  const crossAtContact = startCross + deltaCross * time;
  if (crossAtContact <= spanMin || crossAtContact >= spanMax) return null;

  const normal = axis === 'x' ? { x: outwardSign, y: 0 } : { x: 0, y: outwardSign };
  return { time, normal };
}

/**
 * Sweeps a point against a corner arc of the rounded box. Solves
 * `|start + t * displacement - corner|^2 = radius^2` for the smallest root in `[0, 1]`, only when the
 * point moves toward the corner, and returns the radial normal at the contact point.
 */
function sweepPointAgainstCircle(
  start: Vector2D,
  displacement: Vector2D,
  center: Vector2D,
  radius: number
): BoxContact | null {
  const offset = VectorMath.sub(start, center);
  const approachRate = VectorMath.dot(displacement, offset);
  if (approachRate >= 0) return null;

  const displacementLengthSq = VectorMath.lengthSq(displacement);
  // A subnormal post-slide displacement can square to 0 even when non-zero; avoid dividing by it.
  if (displacementLengthSq <= 0) return null;
  const startClearance = VectorMath.lengthSq(offset) - radius * radius;
  const discriminant = approachRate * approachRate - displacementLengthSq * startClearance;
  if (discriminant <= 0) return null;

  const time = Math.max(0, (-approachRate - Math.sqrt(discriminant)) / displacementLengthSq);
  if (time > 1) return null;

  const contactOffset = VectorMath.add(offset, VectorMath.mul(displacement, time));
  return { time, normal: VectorMath.normalize(contactOffset) };
}

/**
 * Advances a circle from `start` to `end` with continuous obstacle collision and wall-sliding
 * (core_mechanics.md Section 8.4).
 *
 * WHY: At each contact the entity stops on the surface (plus a tiny skin), the inward velocity
 * component is bounced with the standard `-0.2` damping, and the leftover displacement is projected
 * onto the surface tangent so drones carve along cover instead of sticking to it. After
 * `OBSTACLE_SWEEP_MAX_CONTACTS` contacts (inside corners) the entity halts at the last contact.
 */
function sweepAndSlide(
  start: Vector2D,
  end: Vector2D,
  velocity: Vector2D,
  radius: number,
  z: number,
  obstacles: AABB[]
): { position: Vector2D; velocity: Vector2D; impacts: ObstacleImpact[] } {
  const damping = COMBAT_CONFIG.PHYSICS.OBSTACLE_BOUNCE_DAMPING;
  const maxContacts = COMBAT_CONFIG.PHYSICS.OBSTACLE_SWEEP_MAX_CONTACTS;
  const contactSkin = COMBAT_CONFIG.PHYSICS.OBSTACLE_SWEEP_CONTACT_SKIN;

  let segmentStart = start;
  let segmentEnd = end;
  let resolvedVelocity = velocity;
  const impacts: ObstacleImpact[] = [];

  for (let contactIndex = 0; contactIndex < maxContacts; contactIndex++) {
    const contact = sweepCircleAgainstObstacles(segmentStart, segmentEnd, radius, z, obstacles);
    if (!contact) {
      return { position: segmentEnd, velocity: resolvedVelocity, impacts };
    }

    const segmentDisplacement = VectorMath.sub(segmentEnd, segmentStart);
    const contactPosition = VectorMath.add(
      VectorMath.add(segmentStart, VectorMath.mul(segmentDisplacement, contact.time)),
      VectorMath.mul(contact.normal, contactSkin)
    );

    const normalSpeed = VectorMath.dot(resolvedVelocity, contact.normal);
    impacts.push({ obstacleId: contact.obstacleId, normalSpeed: Math.max(0, -normalSpeed) });
    if (normalSpeed < 0) {
      resolvedVelocity = VectorMath.sub(
        resolvedVelocity,
        VectorMath.mul(contact.normal, (1 + damping) * normalSpeed)
      );
    }

    const remainingDisplacement = VectorMath.mul(segmentDisplacement, 1 - contact.time);
    const remainingIntoSurface = VectorMath.dot(remainingDisplacement, contact.normal);
    const slideDisplacement =
      remainingIntoSurface < 0
        ? VectorMath.sub(remainingDisplacement, VectorMath.mul(contact.normal, remainingIntoSurface))
        : remainingDisplacement;

    segmentStart = contactPosition;
    segmentEnd = VectorMath.add(contactPosition, slideDisplacement);
  }

  return { position: segmentStart, velocity: resolvedVelocity, impacts };
}

/**
 * Resolves Circle-vs-AABB obstacle collisions and arena boundary clamping with perpendicular
 * bounce damping (core_mechanics.md Section 8.4) so high-speed movement and enemy hit-recoil never
 * clip into or tunnel through solid monoliths.
 *
 * WHY: When `previousPosition` is given, the step is first swept continuously from the previous
 * position (tunneling-proof at any speed, with wall-sliding). The 2-pass discrete overlap pass then
 * runs on the result to depenetrate entities that started inside cover (spawn overlap or
 * circle-vs-circle separation pushes) and to clamp to the arena border. Callers that integrate
 * movement MUST pass `previousPosition`; discrete-only mode remains for pure position corrections.
 * `impacts` lists the swept contacts (none in discrete-only mode) so callers can apply Kinetic slam
 * damage to Destructible Cover (Section 8.16.10); depenetration pushes are not impacts.
 */
export function resolveCircleObstacles(
  position: Vector2D,
  velocity: Vector2D,
  radius: number,
  z: number,
  obstacles: AABB[],
  previousPosition?: Vector2D
): { position: Vector2D; velocity: Vector2D; impacts: ObstacleImpact[] } {
  let impacts: ObstacleImpact[] = [];
  if (previousPosition) {
    const swept = sweepAndSlide(previousPosition, position, velocity, radius, z, obstacles);
    position = swept.position;
    velocity = swept.velocity;
    impacts = swept.impacts;
  }

  let posX = position.x;
  let posY = position.y;
  let velX = velocity.x;
  let velY = velocity.y;

  const passes = COMBAT_CONFIG.PHYSICS.OBSTACLE_COLLISION_PASSES;
  const damping = COMBAT_CONFIG.PHYSICS.OBSTACLE_BOUNCE_DAMPING;

  for (let pass = 0; pass < passes; pass++) {
    for (const obstacle of obstacles) {
      if (z >= (obstacle.zHeight ?? 0)) continue;

      const closestX = VectorMath.clamp(posX, obstacle.x, obstacle.x + obstacle.width);
      const closestY = VectorMath.clamp(posY, obstacle.y, obstacle.y + obstacle.height);
      const dx = posX - closestX;
      const dy = posY - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq > 0 && distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        posX = closestX + nx * radius;
        posY = closestY + ny * radius;

        const normalSpeed = velX * nx + velY * ny;
        if (normalSpeed < 0) {
          velX -= (1 + damping) * normalSpeed * nx;
          velY -= (1 + damping) * normalSpeed * ny;
        }
      } else if (distSq === 0) {
        const penLeft = posX - obstacle.x;
        const penRight = obstacle.x + obstacle.width - posX;
        const penTop = posY - obstacle.y;
        const penBottom = obstacle.y + obstacle.height - posY;
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);

        if (minPen === penLeft) {
          posX = obstacle.x - radius;
          if (velX > 0) velX *= -damping;
        } else if (minPen === penRight) {
          posX = obstacle.x + obstacle.width + radius;
          if (velX < 0) velX *= -damping;
        } else if (minPen === penTop) {
          posY = obstacle.y - radius;
          if (velY > 0) velY *= -damping;
        } else {
          posY = obstacle.y + obstacle.height + radius;
          if (velY < 0) velY *= -damping;
        }
      }
    }

    // Arena edges are walls with the same impact response as cover (Sec 8.4). Clamping only the
    // position would leave the full into-wall velocity in place, so a pinned unit keeps "moving"
    // into the edge: slow hulls need seconds to cancel it and stay glued to corners meanwhile.
    const maxCoord = COMBAT_CONFIG.ARENA_SIZE - radius;
    if (posX <= radius && velX < 0) velX *= -damping;
    else if (posX >= maxCoord && velX > 0) velX *= -damping;
    if (posY <= radius && velY < 0) velY *= -damping;
    else if (posY >= maxCoord && velY > 0) velY *= -damping;
    posX = VectorMath.clamp(posX, radius, maxCoord);
    posY = VectorMath.clamp(posY, radius, maxCoord);
  }

  return {
    position: { x: posX, y: posY },
    velocity: { x: velX, y: velY },
    impacts
  };
}

/**
 * Evaluates all 4 corners of a blocking AABB and returns the shortest-total-path
 * safe waypoint that has clear line-of-sight from the entity.
 */
export function findCornerWaypoint(
  entity: CombatEntity,
  targetPos: Vector2D,
  blocker: AABB,
  hasLineOfSight: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D | null {
  const corners = VectorMath.getAABBCorners(blocker);
  const safetyMargin = entity.radius + 15;
  const centerX = blocker.x + blocker.width / 2;
  const centerY = blocker.y + blocker.height / 2;

  let bestCorner: Vector2D | null = null;
  let minTotalDist = Infinity;

  for (const corner of corners) {
    const offsetDir = VectorMath.normalize({ x: corner.x - centerX, y: corner.y - centerY });
    const safePoint = VectorMath.add(corner, VectorMath.mul(offsetDir, safetyMargin));
    if (hasLineOfSight(entity, safePoint)) {
      const totalDist =
        VectorMath.dist(entity.position, safePoint) + VectorMath.dist(safePoint, targetPos);
      if (totalDist < minTotalDist) {
        minTotalDist = totalDist;
        bestCorner = safePoint;
      }
    }
  }
  return bestCorner;
}

/**
 * Finds the nearest AABB obstacle corner that breaks the target's line-of-sight
 * so `act_take_cover` can kite behind cover cleanly.
 */
export function findBestCoverPoint(
  entity: CombatEntity,
  target: CombatEntity,
  obstacles: AABB[],
  hasTargetLOS: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D {
  if (obstacles.length === 0) {
    const away = VectorMath.normalize(VectorMath.sub(entity.position, target.position));
    return clampToArena(
      VectorMath.add(entity.position, VectorMath.mul(away, 200)),
      entity.radius + 10
    );
  }

  const sortedObstacles = [...obstacles].sort((a, b) => {
    const centerA = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const centerB = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    return VectorMath.dist(entity.position, centerA) - VectorMath.dist(entity.position, centerB);
  });

  const nearest = sortedObstacles[0];
  const center = { x: nearest.x + nearest.width / 2, y: nearest.y + nearest.height / 2 };
  const margin = entity.radius + 15;
  const candidates = VectorMath.getAABBCorners(nearest).map((corner) => {
    const offsetDir = VectorMath.normalize(VectorMath.sub(corner, center));
    return clampToArena(VectorMath.add(corner, VectorMath.mul(offsetDir, margin)), margin);
  });

  const occluded = candidates.filter((point) => !hasTargetLOS(target, point));
  const pool = occluded.length > 0 ? occluded : candidates;

  pool.sort((a, b) => VectorMath.dist(entity.position, a) - VectorMath.dist(entity.position, b));
  return pool[0];
}

/**
 * Derives a deterministic +/-1 handedness sign from an entity ID so curve direction
 * and obstacle tie-breaking stay reproducible without unseeded RNG.
 */
export function getEntityHandedness(entityId: string): 1 | -1 {
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2 === 0 ? 1 : -1;
}

/**
 * Derives a deterministic starting slot index in [0, slots - 1] from an entity ID
 * so squad drones fan out across distinct patrol phases on tick 0.
 */
export function getEntityPhaseIndex(entityId: string, slots: number): number {
  if (slots <= 1) return 0;
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % slots;
}

/**
 * Finds the nearest AABB obstacle corner (padded by entity radius) that preserves
 * clear line-of-sight to the target so Guardian units can strafe along cover lanes.
 */
export function findCoverLaneCorner(
  entity: CombatEntity,
  target: CombatEntity,
  obstacles: AABB[],
  hasLineOfSight: (origin: CombatEntity, point: Vector2D) => boolean
): Vector2D | null {
  if (obstacles.length === 0) return null;

  const margin = entity.radius + 15;
  const visibleCorners: Vector2D[] = [];

  for (const obstacle of obstacles) {
    const center = { x: obstacle.x + obstacle.width / 2, y: obstacle.y + obstacle.height / 2 };
    for (const corner of VectorMath.getAABBCorners(obstacle)) {
      const offsetDir = VectorMath.normalize(VectorMath.sub(corner, center));
      const safePoint = clampToArena(VectorMath.add(corner, VectorMath.mul(offsetDir, margin)), margin);
      if (hasLineOfSight(target, safePoint)) {
        visibleCorners.push(safePoint);
      }
    }
  }

  if (visibleCorners.length === 0) return null;

  visibleCorners.sort(
    (a, b) => VectorMath.dist(entity.position, a) - VectorMath.dist(entity.position, b)
  );
  return visibleCorners[0];
}

/**
 * Solves the quadratic ballistic intercept equation for a constant-velocity target and scales
 * the lead time by tier `leadAimRatio` (core_mechanics.md Section 8.10).
 */
export function calculatePredictiveAimDirection(
  shooterPos: Vector2D,
  targetPos: Vector2D,
  targetVel: Vector2D,
  projectileSpeed: number,
  leadAimRatio: number,
  maxLeadSeconds: number = COMBAT_CONFIG.PHYSICS.LEAD_AIM_MAX_SECONDS
): Vector2D {
  const toTarget = VectorMath.sub(targetPos, shooterPos);
  const directDist = VectorMath.length(toTarget);
  if (directDist <= 1e-6) {
    return { x: 1, y: 0 };
  }

  const directDir = VectorMath.div(toTarget, directDist);
  const clampedRatio = VectorMath.clamp(leadAimRatio, 0, 1);
  if (clampedRatio <= 0 || projectileSpeed <= 0 || VectorMath.lengthSq(targetVel) <= 1e-6) {
    return directDir;
  }

  const a = VectorMath.lengthSq(targetVel) - projectileSpeed * projectileSpeed;
  const b = 2 * VectorMath.dot(toTarget, targetVel);
  const c = VectorMath.lengthSq(toTarget);

  let exactTime = 0;
  if (Math.abs(a) < 1e-6) {
    exactTime = b < -1e-6 ? -c / b : 0;
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const sqrtDisc = Math.sqrt(discriminant);
      const t1 = (-b - sqrtDisc) / (2 * a);
      const t2 = (-b + sqrtDisc) / (2 * a);
      const positives = [t1, t2].filter((t) => t > 0);
      exactTime = positives.length > 0 ? Math.min(...positives) : 0;
    }
  }

  const leadTime = VectorMath.clamp(exactTime, 0, maxLeadSeconds) * clampedRatio;
  if (leadTime <= 0) {
    return directDir;
  }

  const aimPoint = VectorMath.add(targetPos, VectorMath.mul(targetVel, leadTime));
  return VectorMath.normalize(VectorMath.sub(aimPoint, shooterPos));
}

/**
 * Measures how far an entity center can travel along a unit heading before its circle touches
 * the arena edge or solid cover (core_mechanics.md Section 8.15.4). Edges are inset by the
 * radius and obstacles expanded by it, so the result is free travel for the whole body, not
 * just the center point. Returns 0 when the center already sits inside that forbidden space.
 */
export function getHeadingClearance(
  position: Vector2D,
  heading: Vector2D,
  radius: number,
  z: number,
  obstacles: readonly AABB[]
): number {
  const minCoord = radius;
  const maxCoord = COMBAT_CONFIG.ARENA_SIZE - radius;
  if (position.x < minCoord || position.x > maxCoord || position.y < minCoord || position.y > maxCoord) {
    return 0;
  }

  let clearance = Infinity;
  if (heading.x > 1e-10) clearance = Math.min(clearance, (maxCoord - position.x) / heading.x);
  else if (heading.x < -1e-10) clearance = Math.min(clearance, (minCoord - position.x) / heading.x);
  if (heading.y > 1e-10) clearance = Math.min(clearance, (maxCoord - position.y) / heading.y);
  else if (heading.y < -1e-10) clearance = Math.min(clearance, (minCoord - position.y) / heading.y);

  for (const obstacle of obstacles) {
    if (z >= (obstacle.zHeight ?? 0)) continue;
    const expanded: AABB = {
      ...obstacle,
      x: obstacle.x - radius,
      y: obstacle.y - radius,
      width: obstacle.width + radius * 2,
      height: obstacle.height + radius * 2
    };
    const isInside =
      position.x > expanded.x &&
      position.x < expanded.x + expanded.width &&
      position.y > expanded.y &&
      position.y < expanded.y + expanded.height;
    if (isInside) return 0;
    const hit = VectorMath.intersectRayAABB(position, heading, clearance, expanded);
    if (hit !== null) clearance = Math.min(clearance, hit.distance);
  }

  return Math.max(0, clearance);
}

/** Result of a Cornered Breakout evaluation: the heading to steer with and the commitment state. */
export interface CorneredBreakoutResult {
  desiredVelocity: Vector2D;
  corneredBreakoutUntil?: number;
  corneredBreakoutSign?: 1 | -1;
}

/**
 * Cornered Breakout (core_mechanics.md Section 8.15.4). Archetype headings are computed from the
 * target alone, so a hostile pushed into a corner keeps aiming into the wall and Context Steering
 * pins it there. When the heading has too little clearance, this swaps it for the strafe tangent
 * with more room, keeping the archetype speed, so the hostile slides along the wall and out.
 *
 * WHY the commitment: without it the hostile chatters. One tick of sliding lifts the archetype
 * heading back above the threshold, the next tick aims into the corner again, and the unit
 * jitters in place. Committing to one tangent side for a fixed window carries it clear first.
 */
export function resolveCorneredBreakout(
  entity: CombatEntity,
  desiredVelocity: Vector2D,
  targetPosition: Vector2D,
  obstacles: readonly AABB[],
  timeElapsed: number
): CorneredBreakoutResult {
  const desiredSpeed = VectorMath.length(desiredVelocity);
  if (desiredSpeed <= 1e-6) return { desiredVelocity };

  const toTarget = VectorMath.sub(targetPosition, entity.position);
  const targetDistance = VectorMath.length(toTarget);
  const toTargetDir =
    targetDistance > 1e-6
      ? VectorMath.div(toTarget, targetDistance)
      : { x: Math.cos(entity.rotation), y: Math.sin(entity.rotation) };
  const positiveTangent = { x: -toTargetDir.y, y: toTargetDir.x };

  const committedUntil = entity.corneredBreakoutUntil;
  const committedSign = entity.corneredBreakoutSign;
  if (committedUntil !== undefined && committedSign !== undefined && timeElapsed < committedUntil) {
    return {
      desiredVelocity: VectorMath.mul(positiveTangent, committedSign * desiredSpeed),
      corneredBreakoutUntil: committedUntil,
      corneredBreakoutSign: committedSign
    };
  }

  const clearanceAlong = (heading: Vector2D): number =>
    getHeadingClearance(entity.position, heading, entity.radius, entity.z, obstacles);

  const heading = VectorMath.div(desiredVelocity, desiredSpeed);
  if (clearanceAlong(heading) >= COMBAT_CONFIG.PHYSICS.CORNERED_CLEARANCE_THRESHOLD) {
    return { desiredVelocity };
  }

  const positiveClearance = clearanceAlong(positiveTangent);
  const negativeClearance = clearanceAlong(VectorMath.neg(positiveTangent));
  const breakoutSign: 1 | -1 =
    Math.abs(positiveClearance - negativeClearance) > 1e-6
      ? positiveClearance > negativeClearance
        ? 1
        : -1
      : getEntityHandedness(entity.id);

  return {
    desiredVelocity: VectorMath.mul(positiveTangent, breakoutSign * desiredSpeed),
    corneredBreakoutUntil: timeElapsed + COMBAT_CONFIG.PHYSICS.CORNERED_BREAKOUT_COMMIT_SECONDS,
    corneredBreakoutSign: breakoutSign
  };
}
