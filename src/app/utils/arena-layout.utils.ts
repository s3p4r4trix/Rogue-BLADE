import {
  ARENA_LAYOUT_CONFIG,
  ARENA_TEMPLATE_ORDER,
  ARENA_TEMPLATES,
  ArenaPropRecipe
} from '../constants/arena-layout-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, ArenaLayout, ArenaTemplateId, Vector2D } from '../models/combat-model';

/** Per-recipe jitter draw. A mirrored twin reuses it reflected, so both flanks stay equal. */
interface RecipeJitter {
  offsetX: number;
  offsetY: number;
  widthScale: number;
  heightScale: number;
}

const NO_JITTER: RecipeJitter = { offsetX: 0, offsetY: 0, widthScale: 1, heightScale: 1 };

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
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the seeded layout for an encounter (core_mechanics.md Section 8.16): pick a template,
 * try up to MAX_LAYOUT_ATTEMPTS jittered candidates, fall back to the base template.
 */
export function generateArenaLayout(seed: number): ArenaLayout {
  const random = createSeededRandom(seed);
  const templateIndex = Math.floor(random() * ARENA_TEMPLATE_ORDER.length);
  const templateId = ARENA_TEMPLATE_ORDER[templateIndex];

  for (let attempt = 0; attempt < ARENA_LAYOUT_CONFIG.MAX_LAYOUT_ATTEMPTS; attempt++) {
    const candidate = buildTemplateObstacles(templateId, () => drawJitter(random));
    if (findLayoutViolations(candidate).length === 0) {
      return { seed, templateId, obstacles: candidate };
    }
  }

  return { seed, templateId, obstacles: buildTemplateObstacles(templateId, () => NO_JITTER) };
}

/**
 * Expands a template's recipes into AABBs. `jitterSource` is called once per recipe so a mirrored
 * pair shares one draw.
 */
export function buildTemplateObstacles(
  templateId: ArenaTemplateId,
  jitterSource: () => RecipeJitter = () => NO_JITTER
): AABB[] {
  const obstacles: AABB[] = [];
  for (const recipe of ARENA_TEMPLATES[templateId]) {
    const jitter = jitterSource();
    const placed = applyJitter(recipe, jitter);
    obstacles.push(toObstacle(templateId, obstacles.length, recipe, placed));
    if (recipe.symmetry === 'MIRRORED') {
      const mirrored = { ...placed, x: COMBAT_CONFIG.ARENA_SIZE - placed.x - placed.width };
      obstacles.push(toObstacle(templateId, obstacles.length, recipe, mirrored));
    }
  }
  return obstacles;
}

/**
 * Lists every Section 8.16 rule a layout breaks. An empty list means the layout is safe to deploy.
 * Returning reasons instead of a boolean lets specs show which rule a template broke.
 */
export function findLayoutViolations(obstacles: readonly AABB[]): string[] {
  const cfg = ARENA_LAYOUT_CONFIG;
  const arenaSize = COMBAT_CONFIG.ARENA_SIZE;
  const violations: string[] = [];

  for (const obstacle of obstacles) {
    const right = obstacle.x + obstacle.width;
    const bottom = obstacle.y + obstacle.height;
    if (obstacle.x < cfg.MIN_OBSTACLE_GAP || right > arenaSize - cfg.MIN_OBSTACLE_GAP) {
      violations.push(`${obstacle.id}: closer than ${cfg.MIN_OBSTACLE_GAP} to a side wall`);
    }
    if (obstacle.y < cfg.SPAWN_BAND_DEPTH || bottom > arenaSize - cfg.SPAWN_BAND_DEPTH) {
      violations.push(`${obstacle.id}: intrudes into a spawn band`);
    }
  }

  for (let first = 0; first < obstacles.length; first++) {
    for (let second = first + 1; second < obstacles.length; second++) {
      const separation = getBoxSeparation(obstacles[first], obstacles[second]);
      if (separation < cfg.MIN_OBSTACLE_GAP) {
        violations.push(
          `${obstacles[first].id} / ${obstacles[second].id}: gap ${separation.toFixed(1)} < ${cfg.MIN_OBSTACLE_GAP}`
        );
      }
    }
  }

  for (const probe of getUnreachableProbes(obstacles)) {
    violations.push(`no path from (${probe.x}, ${probe.y}) to the arena center`);
  }

  return violations;
}

/**
 * Euclidean distance between two AABBs (0 when they touch or overlap). Corner-to-corner gaps count
 * diagonally because a circle squeezes past a corner pair along the diagonal.
 */
export function getBoxSeparation(first: AABB, second: AABB): number {
  const gapX = Math.max(first.x - (second.x + second.width), second.x - (first.x + first.width), 0);
  const gapY = Math.max(first.y - (second.y + second.height), second.y - (first.y + first.height), 0);
  return Math.hypot(gapX, gapY);
}

/**
 * Flood-fills walkable grid cells from the arena center and returns the spawn probes it cannot
 * reach. A cell is walkable when the largest unit fits there, so a passing layout lets every
 * archetype travel from any spawn slot to the center.
 */
export function getUnreachableProbes(obstacles: readonly AABB[]): Vector2D[] {
  const cfg = ARENA_LAYOUT_CONFIG;
  const cellSize = cfg.PATH_GRID_CELL;
  const cellsPerSide = Math.floor(COMBAT_CONFIG.ARENA_SIZE / cellSize);
  const toCellIndex = (point: Vector2D): number =>
    Math.min(cellsPerSide - 1, Math.floor(point.y / cellSize)) * cellsPerSide +
    Math.min(cellsPerSide - 1, Math.floor(point.x / cellSize));

  const isWalkable = (cellIndex: number): boolean => {
    const center = {
      x: (cellIndex % cellsPerSide) * cellSize + cellSize / 2,
      y: Math.floor(cellIndex / cellsPerSide) * cellSize + cellSize / 2
    };
    return isPointClear(center, obstacles, cfg.MAX_ENTITY_RADIUS);
  };

  const arenaCenter = { x: COMBAT_CONFIG.ARENA_SIZE / 2, y: COMBAT_CONFIG.ARENA_SIZE / 2 };
  const reached = new Uint8Array(cellsPerSide * cellsPerSide);
  const startCell = toCellIndex(arenaCenter);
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

/** True when a circle of `radius` at `point` stays inside the arena and touches no obstacle. */
function isPointClear(point: Vector2D, obstacles: readonly AABB[], radius: number): boolean {
  const arenaSize = COMBAT_CONFIG.ARENA_SIZE;
  if (point.x < radius || point.y < radius || point.x > arenaSize - radius || point.y > arenaSize - radius) {
    return false;
  }
  return obstacles.every((obstacle) => {
    const nearestX = Math.max(obstacle.x, Math.min(point.x, obstacle.x + obstacle.width));
    const nearestY = Math.max(obstacle.y, Math.min(point.y, obstacle.y + obstacle.height));
    return Math.hypot(point.x - nearestX, point.y - nearestY) >= radius;
  });
}

/** Draws one recipe's jitter in a fixed order so a seed always maps to the same geometry. */
function drawJitter(random: () => number): RecipeJitter {
  const cfg = ARENA_LAYOUT_CONFIG;
  const signedUnit = (): number => random() * 2 - 1;
  return {
    offsetX: signedUnit() * cfg.POSITION_JITTER,
    offsetY: signedUnit() * cfg.POSITION_JITTER,
    widthScale: 1 + signedUnit() * cfg.SIZE_JITTER_RATIO,
    heightScale: 1 + signedUnit() * cfg.SIZE_JITTER_RATIO
  };
}

/** Scales a recipe around its own center, then shifts it. CENTERED props never drift off the midline. */
function applyJitter(
  recipe: ArenaPropRecipe,
  jitter: RecipeJitter
): Pick<AABB, 'x' | 'y' | 'width' | 'height'> {
  const width = Math.round(recipe.width * jitter.widthScale);
  const height = Math.round(recipe.height * jitter.heightScale);
  const centerX =
    recipe.symmetry === 'CENTERED'
      ? COMBAT_CONFIG.ARENA_SIZE / 2
      : recipe.x + recipe.width / 2 + jitter.offsetX;
  const centerY = recipe.y + recipe.height / 2 + jitter.offsetY;
  return {
    x: Math.round(centerX - width / 2),
    y: Math.round(centerY - height / 2),
    width,
    height
  };
}

function toObstacle(
  templateId: ArenaTemplateId,
  index: number,
  recipe: ArenaPropRecipe,
  box: Pick<AABB, 'x' | 'y' | 'width' | 'height'>
): AABB {
  return {
    id: `${templateId.toLowerCase()}-${index}`,
    ...box,
    zHeight: ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT[recipe.propKind],
    propKind: recipe.propKind
  };
}
