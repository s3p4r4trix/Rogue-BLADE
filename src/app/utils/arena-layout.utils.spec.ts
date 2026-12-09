import { describe, expect, it } from 'vitest';
import {
  ARENA_DENSITY_ORDER,
  ARENA_LAYOUT_CONFIG,
  ARENA_SKELETONS,
  ARENA_TEMPLATE_ORDER
} from '../constants/arena-layout-config';
import { AABB, ArenaLayout, ArenaSymmetry } from '../models/combat-model';
import {
  createSeededRandom,
  deriveArenaSeed,
  findLayoutViolations,
  generateArenaLayout,
  getBoxSeparation,
  getSourceSkeletonRecipes,
  getTwinBox,
  getUnreachableProbes
} from './arena-layout.utils';

const SEED_SWEEP = 600;

function boxKey(box: Pick<AABB, 'x' | 'y' | 'width' | 'height'> & { propKind?: string }): string {
  return `${box.x},${box.y},${box.width},${box.height},${box.propKind ?? ''}`;
}

function intersectionArea(first: AABB, second: AABB): number {
  const overlapX = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
  const overlapY = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);
  return Math.max(0, overlapX) * Math.max(0, overlapY);
}

/**
 * Generated once per file. Every sweep test only reads the layouts, and regenerating 600 of them
 * per test pushed the slower tests past the 5s timeout when the full suite runs in parallel.
 */
let cachedSweepLayouts: ArenaLayout[] | null = null;
const sweepLayouts = (): ArenaLayout[] =>
  (cachedSweepLayouts ??= Array.from({ length: SEED_SWEEP }, (_, index) => generateArenaLayout(index * 7919 + 13)));

describe('arena-layout.utils', () => {
  /**
   * WHY: Symmetric rolls generate only the source half of a skeleton and rebuild the rest from
   * twins. That only reproduces the skeleton if each recipe list is itself mirror- and
   * rotation-symmetric; otherwise a skeleton would silently change shape per symmetry mode.
   */
  it.each(ARENA_TEMPLATE_ORDER)('%s skeleton is mirror- and rotation-symmetric', (templateId) => {
    const recipes = ARENA_SKELETONS[templateId];
    const keys = new Set(recipes.map(boxKey));
    for (const recipe of recipes) {
      expect(keys.has(boxKey(getTwinBox(recipe, 'MIRROR_X')))).toBe(true);
      expect(keys.has(boxKey(getTwinBox(recipe, 'ROTATIONAL')))).toBe(true);
    }
    for (const symmetry of ['MIRROR_X', 'ROTATIONAL', 'NONE'] as ArenaSymmetry[]) {
      const source = getSourceSkeletonRecipes(templateId, symmetry);
      const rebuilt = new Set<string>();
      for (const recipe of source) {
        rebuilt.add(boxKey(recipe));
        if (symmetry !== 'NONE') rebuilt.add(boxKey(getTwinBox(recipe, symmetry)));
      }
      expect(rebuilt).toEqual(keys);
    }
  });

  /**
   * WHY: The unjittered skeleton is the last attempt for each skeleton piece. If a base skeleton
   * broke a rule, its structural walls would be dropped and the named layout would lose its shape.
   */
  it.each(ARENA_TEMPLATE_ORDER)('base %s skeleton satisfies every Section 8.16 rule', (templateId) => {
    const pieces = ARENA_SKELETONS[templateId].map((recipe, index) => [
      { id: `base-${index}`, ...recipe, zHeight: 50 }
    ]);
    expect(findLayoutViolations(pieces)).toEqual([]);
  });

  /**
   * WHY: Every encounter ships whatever generateArenaLayout returns. Sweeping many seeds proves the
   * gap, spawn-band, wall, and pathing rules hold for real rolls, including compound pieces.
   */
  it('produces a valid layout for every seed in a wide sweep', () => {
    for (const layout of sweepLayouts()) {
      expect(findLayoutViolations(layout.pieces), `seed ${layout.seed}`).toEqual([]);
      expect(layout.obstacles).toEqual(layout.pieces.flat());
    }
    // 600 generations plus a pathing flood fill each exceed the default 5s under full-suite load.
  }, 30_000);

  /**
   * WHY: The same contract must replay the same cover, or players cannot learn a map and specs
   * cannot pin geometry. Generation must also never read Math.random.
   */
  it('is deterministic per seed and independent of Math.random', () => {
    const originalRandom = Math.random;
    try {
      const first = generateArenaLayout(424242);
      Math.random = () => 0.999;
      const second = generateArenaLayout(424242);
      expect(second).toEqual(first);
    } finally {
      Math.random = originalRandom;
    }
  });

  /**
   * WHY: The point of the feature is that arenas stop looking alike. A sweep must reach every
   * skeleton, symmetry mode, density band, prop kind, and compound shape, and box counts must
   * actually spread from sparse to dense.
   */
  it('covers every skeleton, symmetry, density, prop kind, and compound shape across seeds', () => {
    const layouts = sweepLayouts();
    const seen = (values: string[]): Set<string> => new Set(values);
    expect(seen(layouts.map((layout) => layout.templateId))).toEqual(new Set(ARENA_TEMPLATE_ORDER));
    expect(seen(layouts.map((layout) => layout.symmetry))).toEqual(new Set(['MIRROR_X', 'ROTATIONAL', 'NONE']));
    expect(seen(layouts.map((layout) => layout.density))).toEqual(new Set(ARENA_DENSITY_ORDER));
    expect(seen(layouts.flatMap((layout) => layout.obstacles.map((box) => box.propKind!)))).toEqual(
      new Set(Object.keys(ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT))
    );
    const pieceSizes = seen(layouts.flatMap((layout) => layout.pieces.map((piece) => String(piece.length))));
    expect(pieceSizes).toEqual(new Set(['1', '2', '3']));

    const boxCounts = layouts.map((layout) => layout.obstacles.length);
    expect(Math.min(...boxCounts)).toBeLessThanOrEqual(4);
    expect(Math.max(...boxCounts)).toBeGreaterThanOrEqual(9);
  });

  /**
   * WHY: Density is a promise to the player. A sparse roll must never be cluttered, and dense rolls
   * must actually end up denser than sparse ones on average.
   */
  it('keeps box counts within each density budget and orders densities by average count', () => {
    const totals: Record<string, { boxes: number; layouts: number }> = {};
    for (const layout of sweepLayouts()) {
      const [, maxBoxes] = ARENA_LAYOUT_CONFIG.DENSITY_BOX_BUDGETS[layout.density];
      // Skeleton boxes are always attempted, so a skeleton may exceed a sparse budget on its own.
      const skeletonBoxes = ARENA_SKELETONS[layout.templateId].length;
      expect(layout.obstacles.length).toBeLessThanOrEqual(Math.max(maxBoxes, skeletonBoxes));
      const bucket = (totals[layout.density] ??= { boxes: 0, layouts: 0 });
      bucket.boxes += layout.obstacles.length;
      bucket.layouts++;
    }
    const average = (density: string): number => totals[density].boxes / totals[density].layouts;
    expect(average('SPARSE')).toBeLessThan(average('MEDIUM'));
    expect(average('MEDIUM')).toBeLessThan(average('DENSE'));
  });

  /**
   * WHY: Playtests found 8.5 boxes per arena too cluttered, so budgets and shape weights were cut
   * (core_mechanics.md Section 8.16 items 3 and 6). This pins the outcome so a later tweak cannot
   * silently push arenas back toward clutter.
   */
  it('keeps the average layout at or below 6.5 boxes and dense rolls at or below 10', () => {
    const layouts = sweepLayouts();
    const averageBoxes = layouts.reduce((total, layout) => total + layout.obstacles.length, 0) / layouts.length;
    expect(averageBoxes).toBeLessThanOrEqual(6.5);
    for (const layout of layouts) {
      expect(layout.obstacles.length).toBeLessThanOrEqual(10);
    }
  });

  /**
   * WHY: Symmetry modes promise fairness. A mirrored roll must give both flanks identical cover, and
   * a rotational roll must give the player and enemy sides identical cover, kinds included.
   */
  it('makes MIRROR_X and ROTATIONAL layouts exactly invariant under their transforms', () => {
    let checkedMirror = 0;
    let checkedRotational = 0;
    for (const layout of sweepLayouts()) {
      if (layout.symmetry === 'NONE') continue;
      const symmetry = layout.symmetry;
      const keys = new Set(layout.obstacles.map(boxKey));
      for (const box of layout.obstacles) {
        expect(keys.has(boxKey({ ...getTwinBox(box, symmetry), propKind: box.propKind })), `seed ${layout.seed}`).toBe(
          true
        );
      }
      if (symmetry === 'MIRROR_X') checkedMirror++;
      else checkedRotational++;
    }
    expect(checkedMirror).toBeGreaterThan(0);
    expect(checkedRotational).toBeGreaterThan(0);
  });

  /**
   * WHY: Compound pieces must read and behave as one solid. Boxes in a piece must touch (no hidden
   * slit a unit could wedge into) and must not overlap (overlaps create internal corners that
   * corner navigation could aim at).
   */
  it('builds compound pieces from boxes that touch without overlapping', () => {
    for (const layout of sweepLayouts()) {
      for (const piece of layout.pieces) {
        if (piece.length < 2) continue;
        expect(new Set(piece.map((box) => box.propKind)).size).toBe(1);
        for (let first = 0; first < piece.length; first++) {
          const touchesNeighbor = piece.some(
            (other, index) => index !== first && getBoxSeparation(piece[first], other) === 0
          );
          expect(touchesNeighbor).toBe(true);
          for (let second = first + 1; second < piece.length; second++) {
            expect(intersectionArea(piece[first], piece[second])).toBe(0);
          }
        }
      }
    }
  });

  /**
   * WHY: Every prop must block movement and LOS for hovering drones (z = 25), and must carry a
   * prop kind so the renderer can dress it. Unique ids keep the renderer signature stable.
   */
  it('tags every obstacle with a prop kind, unique id, and a height above hover altitude', () => {
    for (const layout of sweepLayouts().slice(0, 60)) {
      const ids = new Set(layout.obstacles.map((obstacle) => obstacle.id));
      expect(ids.size).toBe(layout.obstacles.length);
      for (const obstacle of layout.obstacles) {
        expect(obstacle.propKind).toBeDefined();
        expect(obstacle.zHeight).toBe(ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT[obstacle.propKind!]);
        expect(obstacle.zHeight).toBeGreaterThan(25);
      }
    }
  });

  /**
   * WHY: Destructibility must be readable from the prop art (Section 8.16.10). Crates, fences,
   * server racks, and wrecks start at full HP from their kind; pylons and pillars carry no HP and
   * never break. Every seed must contain at least one breakable and the HP must not depend on RNG.
   */
  it('gives light props full HP from their kind and leaves heavy props permanent', () => {
    const permanentKinds = new Set(['ZENITH_PYLON', 'RUINED_PILLAR']);
    let breakableCount = 0;
    for (const layout of sweepLayouts().slice(0, 120)) {
      for (const obstacle of layout.obstacles) {
        if (permanentKinds.has(obstacle.propKind!)) {
          expect(obstacle.hp).toBeUndefined();
          expect(obstacle.maxHp).toBeUndefined();
        } else {
          const kindHp = ARENA_LAYOUT_CONFIG.COVER_MAX_HP[obstacle.propKind!];
          expect(kindHp).toBeGreaterThan(0);
          expect(obstacle.hp).toBe(kindHp);
          expect(obstacle.maxHp).toBe(kindHp);
          breakableCount++;
        }
      }
    }
    expect(breakableCount).toBeGreaterThan(0);
  });

  /**
   * WHY: Seeds come from mission ids. Distinct contracts must map to distinct seeds, empty ids
   * must not crash, and the hash must stay an unsigned 32-bit integer for mulberry32.
   */
  it('derives stable unsigned 32-bit seeds from mission ids', () => {
    expect(deriveArenaSeed('')).toBe(ARENA_LAYOUT_CONFIG.FNV_OFFSET_BASIS);
    expect(deriveArenaSeed('a')).toBe(0xe40c292c);
    const seeds = new Set<number>();
    for (let index = 0; index < 200; index++) {
      const seed = deriveArenaSeed(`mission-1765270000000-${index}`);
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(2 ** 32);
      seeds.add(seed);
    }
    expect(seeds.size).toBe(200);
  });

  /**
   * WHY: mulberry32 must emit values in [0, 1) for every seed, including 0 and the 32-bit
   * extremes, or the template pick could index past the end of ARENA_TEMPLATE_ORDER.
   */
  it('keeps the seeded random stream inside [0, 1) at extreme seeds', () => {
    for (const seed of [0, 1, 2 ** 32 - 1, Number.MAX_SAFE_INTEGER, -1]) {
      const random = createSeededRandom(seed);
      for (let draw = 0; draw < 500; draw++) {
        const value = random();
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    }
  });

  /**
   * WHY: The gap rule (Section 8.4) is the reason narrow passages do not trap units. The
   * validator must catch a too-narrow gap, including a diagonal corner-to-corner squeeze.
   */
  it('flags gaps narrower than MIN_OBSTACLE_GAP, measured diagonally at corners', () => {
    const gap = ARENA_LAYOUT_CONFIG.MIN_OBSTACLE_GAP;
    const left: AABB = { id: 'left', x: 200, y: 300, width: 60, height: 60, zHeight: 50 };
    const tooClose: AABB = { ...left, id: 'close', x: 260 + gap - 1 };
    const diagonalOk: AABB = { ...left, id: 'diag', x: 260 + 40, y: 360 + 40 };

    expect(getBoxSeparation(left, tooClose)).toBe(gap - 1);
    expect(getBoxSeparation(left, diagonalOk)).toBeCloseTo(Math.hypot(40, 40));
    expect(getBoxSeparation(left, { ...left, x: 230 })).toBe(0);
    expect(findLayoutViolations([[left], [tooClose]]).some((reason) => reason.includes('gap'))).toBe(true);
    expect(findLayoutViolations([[left], [diagonalOk]])).toEqual([]);
    expect(findLayoutViolations([[left, tooClose]])).toEqual([]);
  });

  /**
   * WHY: Gap checks alone cannot prove reachability: a wall of boxes each 52 apart is fine, but a
   * single wall spanning the arena seals the enemy spawn from the center. The flood fill must catch it.
   */
  it('reports unreachable spawn probes when a barrier seals the arena', () => {
    const barrier: AABB = { id: 'barrier', x: 0, y: 300, width: 800, height: 40, zHeight: 50 };
    const unreachable = getUnreachableProbes([barrier]);
    expect(unreachable.map((probe) => probe.y)).toEqual([90, 90, 90]);
    expect(getUnreachableProbes([])).toEqual([]);
  });

  /**
   * WHY: Spawn rows sit inside the spawn bands. A prop there would overlap freshly spawned units.
   */
  it('flags props intruding into spawn bands or hugging side walls', () => {
    const inEnemyBand: AABB = { id: 'band', x: 300, y: 100, width: 40, height: 40, zHeight: 50 };
    const onWall: AABB = { id: 'wall', x: 10, y: 300, width: 40, height: 40, zHeight: 50 };
    expect(findLayoutViolations([[inEnemyBand]]).some((reason) => reason.includes('spawn band'))).toBe(true);
    expect(findLayoutViolations([[onWall]]).some((reason) => reason.includes('side wall'))).toBe(true);
  });
});
