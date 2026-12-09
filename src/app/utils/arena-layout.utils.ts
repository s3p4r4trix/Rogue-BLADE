import {
  ARENA_DENSITY_ORDER,
  ARENA_HAZARD_CONFIG,
  ARENA_LAYOUT_CONFIG,
  ARENA_SKELETONS,
  ARENA_TEMPLATE_ORDER,
  ArenaPieceShape,
  ArenaPropRole,
  ArenaSkeletonRecipe,
  NumericRange
} from '../constants/arena-layout-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AABB,
  ArenaHazardKind,
  ArenaHazardZone,
  ArenaLayout,
  ArenaPropKind,
  ArenaSymmetry,
  ArenaTemplateId,
  Vector2D
} from '../models/combat-model';

/** Axis-aligned rectangle without identity, used while a piece is still being shaped. */
type Box = Pick<AABB, 'x' | 'y' | 'width' | 'height'>;

/** A rolled piece before placement: touching boxes in local space plus the kind that dresses them. */
interface PieceDraft {
  boxes: Box[];
  propKind: ArenaPropKind;
}

/** Seeded uniform draw source in `[0, 1)`. */
type RandomSource = () => number;

const ARENA_SIZE = COMBAT_CONFIG.ARENA_SIZE;
const ARENA_CENTER = ARENA_SIZE / 2;

/**
 * Hashes a mission id into a 32-bit arena seed (FNV-1a). Mission ids are already unique per
 * contract, so the seed needs no extra persisted field and replays of one contract match.
 */
export function deriveArenaSeed(sourceText: string): number {
  let hash: number = ARENA_LAYOUT_CONFIG.FNV_OFFSET_BASIS;
  for (let index = 0; index < sourceText.length; index++) {
    hash ^= sourceText.charCodeAt(index);
    hash = Math.imul(hash, ARENA_LAYOUT_CONFIG.FNV_PRIME);
  }
  return hash >>> 0;
}

/**
 * mulberry32 PRNG. Layout generation must never touch `Math.random`, or the same contract would
 * produce different cover on every launch and specs could not pin geometry.
 */
export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the seeded layout for an encounter (core_mechanics.md Section 8.16). Rolls symmetry,
 * density, and skeleton, places the skeleton, then scatters compound pieces up to the box budget.
 * Every piece is validated against everything already placed, so the result is always valid.
 */
export function generateArenaLayout(seed: number): ArenaLayout {
  const cfg = ARENA_LAYOUT_CONFIG;
  const random = createSeededRandom(seed);
  const symmetry = pickWeighted(random, cfg.SYMMETRY_WEIGHTS);
  const density = ARENA_DENSITY_ORDER[Math.floor(random() * ARENA_DENSITY_ORDER.length)];
  const boxBudget = randomInt(random, cfg.DENSITY_BOX_BUDGETS[density]);
  const templateId = ARENA_TEMPLATE_ORDER[Math.floor(random() * ARENA_TEMPLATE_ORDER.length)];

  const pieces: AABB[][] = [];
  const countBoxes = (): number => pieces.reduce((total, piece) => total + piece.length, 0);

  for (const recipe of getSourceSkeletonRecipes(templateId, symmetry)) {
    const propKind = pickOne(random, cfg.ROLE_PROP_KINDS[recipe.role]);
    const onAxis = isOnSymmetryAxis(recipe, symmetry);
    for (let attempt = 0; attempt <= cfg.MAX_SKELETON_ATTEMPTS; attempt++) {
      const box =
        attempt < cfg.MAX_SKELETON_ATTEMPTS ? jitterSkeletonRecipe(random, recipe, onAxis) : toBox(recipe);
      const candidates = withTwin([box], symmetry, onAxis).map((boxes) => tagPiece(boxes, propKind));
      if (tryAcceptPieces(pieces, candidates)) break;
    }
  }

  for (let attempt = 0; attempt < cfg.MAX_SCATTER_ATTEMPTS && countBoxes() < boxBudget; attempt++) {
    const draft = rollScatterPiece(random);
    const placedBoxes = placeInSourceRegion(random, draft.boxes, symmetry);
    if (!placedBoxes) continue;
    const candidates = withTwin(placedBoxes, symmetry, false).map((boxes) => tagPiece(boxes, draft.propKind));
    // A piece that would overshoot the budget is skipped so a sparse roll never turns cluttered.
    if (countBoxes() + candidates.flat().length > boxBudget) continue;
    tryAcceptPieces(pieces, candidates);
  }

  const prefix = templateId.toLowerCase().replace('_', '-');
  const identifiedPieces = pieces.map((piece, pieceIndex) =>
    piece.map((box, boxIndex) => ({ ...box, id: `${prefix}-${pieceIndex}-${boxIndex}` }))
  );
  const obstacles = identifiedPieces.flat();
  const hazards = rollHazardZones(random, symmetry, obstacles);
  return { seed, templateId, symmetry, density, pieces: identifiedPieces, obstacles, hazards };
}

/**
 * Lists every Section 8.17 rule a set of hazard zones breaks against the given cover. An empty list
 * means every zone sits on open floor and every spawn keeps a hazard-free route to the center.
 */
export function findHazardViolations(hazards: readonly ArenaHazardZone[], obstacles: readonly Box[]): string[] {
  const violations: string[] = [];
  hazards.forEach((zone, index) => {
    if (!isHazardInsideField(zone)) violations.push(`${zone.id}: leaves the hazard field`);
    if (!isPointClear(zone.center, obstacles, ARENA_LAYOUT_CONFIG.MAX_ENTITY_RADIUS)) {
      violations.push(`${zone.id}: center sits under cover`);
    }
    for (const other of hazards.slice(index + 1)) {
      if (!hasZoneGap(zone, other)) violations.push(`${zone.id} / ${other.id}: closer than the zone gap`);
    }
  });
  for (const probe of getUnreachableProbes(obstacles, hazards)) {
    violations.push(`no hazard-free path from (${probe.x}, ${probe.y}) to the arena center`);
  }
  return violations;
}

/**
 * Lists every Section 8.16 rule a set of pieces breaks. Boxes inside one piece may touch; boxes of
 * different pieces must keep the full gap. An empty list means the layout is safe to deploy.
 */
export function findLayoutViolations(pieces: readonly (readonly AABB[])[]): string[] {
  const cfg = ARENA_LAYOUT_CONFIG;
  const violations: string[] = [];

  for (const box of pieces.flat()) {
    if (box.x < cfg.MIN_OBSTACLE_GAP || box.x + box.width > ARENA_SIZE - cfg.MIN_OBSTACLE_GAP) {
      violations.push(`${box.id}: closer than ${cfg.MIN_OBSTACLE_GAP} to a side wall`);
    }
    if (box.y < cfg.SPAWN_BAND_DEPTH || box.y + box.height > ARENA_SIZE - cfg.SPAWN_BAND_DEPTH) {
      violations.push(`${box.id}: intrudes into a spawn band`);
    }
  }

  for (let first = 0; first < pieces.length; first++) {
    for (let second = first + 1; second < pieces.length; second++) {
      for (const firstBox of pieces[first]) {
        for (const secondBox of pieces[second]) {
          const separation = getBoxSeparation(firstBox, secondBox);
          if (separation < cfg.MIN_OBSTACLE_GAP) {
            violations.push(
              `${firstBox.id} / ${secondBox.id}: gap ${separation.toFixed(1)} < ${cfg.MIN_OBSTACLE_GAP}`
            );
          }
        }
      }
    }
  }

  for (const probe of getUnreachableProbes(pieces.flat())) {
    violations.push(`no path from (${probe.x}, ${probe.y}) to the arena center`);
  }
  return violations;
}

/**
 * Euclidean distance between two AABBs (0 when they touch or overlap). Corner-to-corner gaps count
 * diagonally because a circle squeezes past a corner pair along the diagonal.
 */
export function getBoxSeparation(first: Box, second: Box): number {
  const gapX = Math.max(first.x - (second.x + second.width), second.x - (first.x + first.width), 0);
  const gapY = Math.max(first.y - (second.y + second.height), second.y - (first.y + first.height), 0);
  return Math.hypot(gapX, gapY);
}

/**
 * Flood-fills walkable grid cells from the arena center and returns the spawn probes it cannot
 * reach. A cell is walkable when the largest unit fits there, so a passing layout lets every
 * archetype travel from any spawn slot to the center. Passing hazard zones also marks the cells a
 * unit would touch them from as unwalkable, which proves a hazard-free route exists.
 */
export function getUnreachableProbes(
  obstacles: readonly Box[],
  hazards: readonly ArenaHazardZone[] = []
): Vector2D[] {
  const cfg = ARENA_LAYOUT_CONFIG;
  const cellSize = cfg.PATH_GRID_CELL;
  const cellsPerSide = Math.floor(ARENA_SIZE / cellSize);
  const toCellIndex = (point: Vector2D): number =>
    Math.min(cellsPerSide - 1, Math.floor(point.y / cellSize)) * cellsPerSide +
    Math.min(cellsPerSide - 1, Math.floor(point.x / cellSize));

  const isWalkable = (cellIndex: number): boolean => {
    const center = {
      x: (cellIndex % cellsPerSide) * cellSize + cellSize / 2,
      y: Math.floor(cellIndex / cellsPerSide) * cellSize + cellSize / 2
    };
    return (
      isPointClear(center, obstacles, cfg.MAX_ENTITY_RADIUS) &&
      hazards.every(
        (zone) => Math.hypot(center.x - zone.center.x, center.y - zone.center.y) >= zone.radius + cfg.MAX_ENTITY_RADIUS
      )
    );
  };

  const reached = new Uint8Array(cellsPerSide * cellsPerSide);
  const startCell = toCellIndex({ x: ARENA_CENTER, y: ARENA_CENTER });
  const frontier: number[] = [];
  if (isWalkable(startCell)) {
    reached[startCell] = 1;
    frontier.push(startCell);
  }

  for (let head = 0; head < frontier.length; head++) {
    const cell = frontier[head];
    const column = cell % cellsPerSide;
    const neighbors = [
      column > 0 ? cell - 1 : -1,
      column < cellsPerSide - 1 ? cell + 1 : -1,
      cell - cellsPerSide,
      cell + cellsPerSide
    ];
    for (const neighbor of neighbors) {
      if (neighbor < 0 || neighbor >= reached.length || reached[neighbor]) continue;
      if (!isWalkable(neighbor)) continue;
      reached[neighbor] = 1;
      frontier.push(neighbor);
    }
  }

  const probes: Vector2D[] = [];
  for (const y of cfg.PATH_PROBE_YS) {
    for (const x of cfg.PATH_PROBE_XS) probes.push({ x, y });
  }
  return probes.filter((probe) => !reached[toCellIndex(probe)]);
}

/**
 * Returns the skeleton recipes a symmetry mode generates directly. Symmetric modes keep only the
 * source half (plus axis pieces) because twins rebuild the rest; `NONE` keeps every recipe.
 */
export function getSourceSkeletonRecipes(
  templateId: ArenaTemplateId,
  symmetry: ArenaSymmetry
): ArenaSkeletonRecipe[] {
  return ARENA_SKELETONS[templateId].filter((recipe) => {
    if (symmetry === 'NONE' || isOnSymmetryAxis(recipe, symmetry)) return true;
    const centerX = recipe.x + recipe.width / 2;
    const centerY = recipe.y + recipe.height / 2;
    if (symmetry === 'MIRROR_X') return centerX < ARENA_CENTER;
    return centerY < ARENA_CENTER || (centerY === ARENA_CENTER && centerX < ARENA_CENTER);
  });
}

/** Twin of a box under a symmetry mode: reflected across the vertical midline or rotated 180 degrees. */
export function getTwinBox(box: Box, symmetry: Exclude<ArenaSymmetry, 'NONE'>): Box {
  return {
    x: ARENA_SIZE - box.x - box.width,
    y: symmetry === 'ROTATIONAL' ? ARENA_SIZE - box.y - box.height : box.y,
    width: box.width,
    height: box.height
  };
}

/**
 * Accepts candidate pieces only if the combined layout still passes every rule. Checks the cheap
 * bounds and gap rules first and runs the flood fill only for survivors.
 */
function tryAcceptPieces(pieces: AABB[][], candidates: AABB[][]): boolean {
  const cfg = ARENA_LAYOUT_CONFIG;
  for (const box of candidates.flat()) {
    if (
      box.x < cfg.MIN_OBSTACLE_GAP ||
      box.x + box.width > ARENA_SIZE - cfg.MIN_OBSTACLE_GAP ||
      box.y < cfg.SPAWN_BAND_DEPTH ||
      box.y + box.height > ARENA_SIZE - cfg.SPAWN_BAND_DEPTH
    ) {
      return false;
    }
  }

  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const others = [...pieces, ...candidates.slice(candidateIndex + 1)].flat();
    for (const box of candidates[candidateIndex]) {
      for (const other of others) {
        if (getBoxSeparation(box, other) < cfg.MIN_OBSTACLE_GAP) return false;
      }
    }
  }

  if (getUnreachableProbes([...pieces.flat(), ...candidates.flat()]).length > 0) return false;
  pieces.push(...candidates);
  return true;
}

/**
 * Rolls hazard zones onto the finished cover (core_mechanics.md Section 8.17). Runs last on the
 * shared stream so cover for every existing seed stays identical. A zone and its twin are accepted
 * together only if every rule still holds, so the result never needs a fallback.
 */
function rollHazardZones(random: RandomSource, symmetry: ArenaSymmetry, obstacles: readonly AABB[]): ArenaHazardZone[] {
  const cfg = ARENA_HAZARD_CONFIG;
  const zoneBudget = randomInt(random, cfg.ZONE_BUDGET);
  const accepted: ArenaHazardZone[] = [];

  for (let attempt = 0; attempt < cfg.MAX_HAZARD_ATTEMPTS && accepted.length < zoneBudget; attempt++) {
    const kind: ArenaHazardKind = pickWeighted(random, cfg.KIND_WEIGHTS);
    const radius = randomInt(random, cfg.RADIUS[kind]);
    const center = placeHazardCenter(random, radius, symmetry);
    if (!center) continue;

    const candidates: Omit<ArenaHazardZone, 'id'>[] = [{ kind, radius, center }];
    if (symmetry !== 'NONE') candidates.push({ kind, radius, center: getTwinPoint(center, symmetry) });
    // A twin pair that would overshoot the budget is skipped so the zone count stays in range.
    if (accepted.length + candidates.length > zoneBudget) continue;

    const withIds = candidates.map((zone, offset) => ({ id: `hazard-${accepted.length + offset}`, ...zone }));
    const combined = [...accepted, ...withIds];
    const candidatesValid = withIds.every(
      (zone) => isHazardInsideField(zone) && isPointClear(zone.center, obstacles, ARENA_LAYOUT_CONFIG.MAX_ENTITY_RADIUS)
    );
    const gapsValid = withIds.every((zone) => combined.every((other) => other === zone || hasZoneGap(zone, other)));
    if (!candidatesValid || !gapsValid) continue;
    if (getUnreachableProbes(obstacles, combined).length > 0) continue;
    accepted.push(...withIds);
  }
  return accepted;
}

/**
 * Draws a zone center inside the hazard field and the symmetry mode's source half. Integer
 * coordinates keep twins exactly symmetric. Returns null when the circle cannot fit the half.
 */
function placeHazardCenter(random: RandomSource, radius: number, symmetry: ArenaSymmetry): Vector2D | null {
  const cfg = ARENA_LAYOUT_CONFIG;
  const minX = cfg.MIN_OBSTACLE_GAP + radius;
  let maxX = ARENA_SIZE - cfg.MIN_OBSTACLE_GAP - radius;
  const minY = cfg.SPAWN_BAND_DEPTH + radius;
  let maxY = ARENA_SIZE - cfg.SPAWN_BAND_DEPTH - radius;
  if (symmetry === 'MIRROR_X') maxX = Math.min(maxX, ARENA_CENTER);
  if (symmetry === 'ROTATIONAL') maxY = Math.min(maxY, ARENA_CENTER);
  if (maxX < minX || maxY < minY) return null;
  return {
    x: Math.round(minX + random() * (maxX - minX)),
    y: Math.round(minY + random() * (maxY - minY))
  };
}

/** Twin of a point under a symmetry mode, matching `getTwinBox`. */
function getTwinPoint(point: Vector2D, symmetry: Exclude<ArenaSymmetry, 'NONE'>): Vector2D {
  return { x: ARENA_SIZE - point.x, y: symmetry === 'ROTATIONAL' ? ARENA_SIZE - point.y : point.y };
}

/** The whole circle stays clear of the side walls and the spawn bands. */
function isHazardInsideField(zone: Omit<ArenaHazardZone, 'id'>): boolean {
  const cfg = ARENA_LAYOUT_CONFIG;
  return (
    zone.center.x - zone.radius >= cfg.MIN_OBSTACLE_GAP &&
    zone.center.x + zone.radius <= ARENA_SIZE - cfg.MIN_OBSTACLE_GAP &&
    zone.center.y - zone.radius >= cfg.SPAWN_BAND_DEPTH &&
    zone.center.y + zone.radius <= ARENA_SIZE - cfg.SPAWN_BAND_DEPTH
  );
}

/** Zones keep a full-unit lane between their edges and never overlap. */
function hasZoneGap(first: Omit<ArenaHazardZone, 'id'>, second: Omit<ArenaHazardZone, 'id'>): boolean {
  const centerDistance = Math.hypot(first.center.x - second.center.x, first.center.y - second.center.y);
  return centerDistance >= first.radius + second.radius + ARENA_HAZARD_CONFIG.ZONE_GAP;
}

/** A recipe on the symmetry axis is its own twin, so it is placed once and never shifted off-axis. */
function isOnSymmetryAxis(recipe: Box, symmetry: ArenaSymmetry): boolean {
  const centerX = recipe.x + recipe.width / 2;
  const centerY = recipe.y + recipe.height / 2;
  if (symmetry === 'MIRROR_X') return centerX === ARENA_CENTER;
  if (symmetry === 'ROTATIONAL') return centerX === ARENA_CENTER && centerY === ARENA_CENTER;
  return false;
}

/** Returns the piece plus its twin (if the mode has one and the piece is not on the axis). */
function withTwin(boxes: Box[], symmetry: ArenaSymmetry, onAxis: boolean): Box[][] {
  if (symmetry === 'NONE' || onAxis) return [boxes];
  return [boxes, boxes.map((box) => getTwinBox(box, symmetry))];
}

function toBox(recipe: ArenaSkeletonRecipe): Box {
  return { x: recipe.x, y: recipe.y, width: recipe.width, height: recipe.height };
}

function tagPiece(boxes: Box[], propKind: ArenaPropKind): AABB[] {
  return boxes.map((box) => ({
    id: '',
    ...box,
    zHeight: ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT[propKind],
    propKind
  }));
}

/**
 * Jitters a skeleton recipe around its own center. Axis recipes keep their center on the axis and
 * an even width so the mirrored arena stays exactly symmetric after rounding.
 */
function jitterSkeletonRecipe(random: RandomSource, recipe: ArenaSkeletonRecipe, onAxis: boolean): Box {
  const cfg = ARENA_LAYOUT_CONFIG;
  const signedUnit = (): number => random() * 2 - 1;
  const offsetX = signedUnit() * cfg.SKELETON_POSITION_JITTER;
  const offsetY = signedUnit() * cfg.SKELETON_POSITION_JITTER;
  const widthScale = 1 + signedUnit() * cfg.SKELETON_SIZE_JITTER_RATIO;
  const heightScale = 1 + signedUnit() * cfg.SKELETON_SIZE_JITTER_RATIO;

  const width = onAxis
    ? 2 * Math.round((recipe.width * widthScale) / 2)
    : Math.round(recipe.width * widthScale);
  const height = Math.round(recipe.height * heightScale);
  const centerX = onAxis ? ARENA_CENTER : recipe.x + recipe.width / 2 + offsetX;
  const centerY = recipe.y + recipe.height / 2 + offsetY;
  return { x: Math.round(centerX - width / 2), y: Math.round(centerY - height / 2), width, height };
}

/** Rolls a scatter piece in local space (origin at its bounding-box corner), oriented at random. */
function rollScatterPiece(random: RandomSource): PieceDraft {
  const cfg = ARENA_LAYOUT_CONFIG;
  const shape: ArenaPieceShape = pickWeighted(random, cfg.SHAPE_WEIGHTS);
  let draft: PieceDraft;

  switch (shape) {
    case 'L_WALL':
    case 'T_WALL': {
      const thickness = randomInt(random, cfg.ARM_THICKNESS);
      const primaryLength = randomInt(random, cfg.L_PRIMARY_ARM_LENGTH);
      const secondaryLength = randomInt(random, cfg.L_SECONDARY_ARM_LENGTH);
      const secondaryX = shape === 'L_WALL' ? 0 : Math.round(primaryLength / 2 - thickness / 2);
      draft = {
        boxes: [
          { x: 0, y: 0, width: primaryLength, height: thickness },
          { x: secondaryX, y: thickness, width: thickness, height: secondaryLength }
        ],
        propKind: pickOne(random, cfg.ROLE_PROP_KINDS.WALL)
      };
      break;
    }
    case 'CLUSTER': {
      const side = randomInt(random, cfg.CLUSTER_BOX_SIZE);
      draft = {
        boxes: [
          { x: 0, y: 0, width: side, height: side },
          { x: side, y: 0, width: side, height: side },
          { x: 0, y: side, width: side, height: side }
        ],
        propKind: pickOne(random, cfg.CLUSTER_PROP_KINDS)
      };
      break;
    }
    case 'STAIR': {
      const side = randomInt(random, cfg.STAIR_BOX_SIZE);
      const step = Math.round(side * cfg.STAIR_STEP_RATIO);
      draft = {
        boxes: [0, 1, 2].map((index) => ({ x: index * step, y: index * side, width: side, height: side })),
        propKind: pickOne(random, cfg.STAIR_PROP_KINDS)
      };
      break;
    }
    default: {
      const role: ArenaPropRole = pickWeighted(random, cfg.SINGLE_ROLE_WEIGHTS);
      const sizes = cfg.ROLE_SIZES[role];
      const longSide = randomInt(random, sizes.long);
      const shortSide = role === 'COLUMN' ? longSide : randomInt(random, sizes.short);
      draft = {
        boxes: [{ x: 0, y: 0, width: longSide, height: shortSide }],
        propKind: pickOne(random, cfg.ROLE_PROP_KINDS[role])
      };
    }
  }

  return { ...draft, boxes: orientBoxes(random, draft.boxes) };
}

/**
 * Applies a random orientation: optional axis swap, then optional x and y flips inside the
 * piece's bounding box. Eight orientations from one recipe keep compound shapes varied.
 */
function orientBoxes(random: RandomSource, boxes: Box[]): Box[] {
  const swapAxes = random() < 0.5;
  const flipX = random() < 0.5;
  const flipY = random() < 0.5;
  const swapped = swapAxes
    ? boxes.map((box) => ({ x: box.y, y: box.x, width: box.height, height: box.width }))
    : boxes;
  const bounds = getBounds(swapped);
  return swapped.map((box) => ({
    x: flipX ? bounds.width - box.x - box.width : box.x,
    y: flipY ? bounds.height - box.y - box.height : box.y,
    width: box.width,
    height: box.height
  }));
}

/**
 * Drops a local-space piece at a uniform position whose center lies in the symmetry mode's source
 * half and inside the wall and spawn-band margins. Returns null when the piece cannot fit.
 */
function placeInSourceRegion(random: RandomSource, boxes: Box[], symmetry: ArenaSymmetry): Box[] | null {
  const cfg = ARENA_LAYOUT_CONFIG;
  const bounds = getBounds(boxes);
  const minCenterX = cfg.MIN_OBSTACLE_GAP + bounds.width / 2;
  let maxCenterX = ARENA_SIZE - cfg.MIN_OBSTACLE_GAP - bounds.width / 2;
  const minCenterY = cfg.SPAWN_BAND_DEPTH + bounds.height / 2;
  let maxCenterY = ARENA_SIZE - cfg.SPAWN_BAND_DEPTH - bounds.height / 2;
  if (symmetry === 'MIRROR_X') maxCenterX = Math.min(maxCenterX, ARENA_CENTER);
  if (symmetry === 'ROTATIONAL') maxCenterY = Math.min(maxCenterY, ARENA_CENTER);
  if (maxCenterX < minCenterX || maxCenterY < minCenterY) return null;

  const originX = Math.round(minCenterX + random() * (maxCenterX - minCenterX) - bounds.width / 2);
  const originY = Math.round(minCenterY + random() * (maxCenterY - minCenterY) - bounds.height / 2);
  return boxes.map((box) => ({ ...box, x: box.x + originX, y: box.y + originY }));
}

function getBounds(boxes: Box[]): { width: number; height: number } {
  return {
    width: Math.max(...boxes.map((box) => box.x + box.width)),
    height: Math.max(...boxes.map((box) => box.y + box.height))
  };
}

/** Point-in-arena check for the flood fill: a circle of `radius` touches no wall and no box. */
function isPointClear(point: Vector2D, obstacles: readonly Box[], radius: number): boolean {
  if (point.x < radius || point.y < radius || point.x > ARENA_SIZE - radius || point.y > ARENA_SIZE - radius) {
    return false;
  }
  return obstacles.every((obstacle) => {
    const nearestX = Math.max(obstacle.x, Math.min(point.x, obstacle.x + obstacle.width));
    const nearestY = Math.max(obstacle.y, Math.min(point.y, obstacle.y + obstacle.height));
    return Math.hypot(point.x - nearestX, point.y - nearestY) >= radius;
  });
}

/** Uniform integer in an inclusive range. */
function randomInt(random: RandomSource, range: NumericRange): number {
  return range[0] + Math.floor(random() * (range[1] - range[0] + 1));
}

function pickOne<T>(random: RandomSource, options: readonly T[]): T {
  return options[Math.floor(random() * options.length)];
}

/** Weighted pick over a record of weights, iterated in insertion order for determinism. */
function pickWeighted<Key extends string>(random: RandomSource, weights: Record<Key, number>): Key {
  const entries = Object.entries(weights) as [Key, number][];
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}
