import { describe, expect, it } from 'vitest';
import {
  ARENA_LAYOUT_CONFIG,
  ARENA_TEMPLATE_ORDER,
  ARENA_TEMPLATES
} from '../constants/arena-layout-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, ArenaTemplateId } from '../models/combat-model';
import {
  buildTemplateObstacles,
  createSeededRandom,
  deriveArenaSeed,
  findLayoutViolations,
  generateArenaLayout,
  getBoxSeparation,
  getUnreachableProbes
} from './arena-layout.utils';

const SEED_SWEEP = 600;

describe('arena-layout.utils', () => {
  /**
   * WHY: The unjittered base template is the fallback when every jittered roll fails. If a base
   * template broke a rule, that fallback could seal a lane or trap a Phalanx Tank at spawn.
   */
  it.each(ARENA_TEMPLATE_ORDER)('base %s template satisfies every Section 8.16 rule', (templateId) => {
    expect(findLayoutViolations(buildTemplateObstacles(templateId))).toEqual([]);
  });

  /**
   * WHY: Every encounter ships whatever generateArenaLayout returns. Sweeping many seeds proves the
   * gap, spawn-band, wall, and pathing rules hold for real rolls, not just the base templates.
   */
  it('produces a valid layout for every seed in a wide sweep', () => {
    for (let seed = 0; seed < SEED_SWEEP; seed++) {
      const layout = generateArenaLayout(seed * 7919 + 13);
      expect(findLayoutViolations(layout.obstacles), `seed ${layout.seed}`).toEqual([]);
    }
  });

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
   * WHY: Variety is the point of the feature. A sweep that collapsed onto one template, or that
   * always fell back to the unjittered base, would look procedural on paper only.
   */
  it('reaches all four templates and jitters geometry across seeds', () => {
    const templateCounts = new Map<ArenaTemplateId, number>();
    let jitteredLayouts = 0;
    for (let seed = 0; seed < SEED_SWEEP; seed++) {
      const layout = generateArenaLayout(seed * 7919 + 13);
      templateCounts.set(layout.templateId, (templateCounts.get(layout.templateId) ?? 0) + 1);
      if (JSON.stringify(layout.obstacles) !== JSON.stringify(buildTemplateObstacles(layout.templateId))) {
        jitteredLayouts++;
      }
    }
    for (const templateId of ARENA_TEMPLATE_ORDER) {
      expect(templateCounts.get(templateId) ?? 0).toBeGreaterThan(SEED_SWEEP / 8);
    }
    expect(jitteredLayouts).toBeGreaterThan(SEED_SWEEP * 0.9);
  });

  /**
   * WHY: Mirrored flanks keep the passive squad from favoring one side. A twin that drifted
   * independently would hand one flank a wider lane.
   */
  it('keeps mirrored twins reflected and centered props on the midline', () => {
    const arenaSize = COMBAT_CONFIG.ARENA_SIZE;
    for (let seed = 1; seed <= 50; seed++) {
      const layout = generateArenaLayout(seed);
      let obstacleIndex = 0;
      for (const recipe of ARENA_TEMPLATES[layout.templateId]) {
        const placed = layout.obstacles[obstacleIndex++];
        if (recipe.symmetry === 'MIRRORED') {
          const twin = layout.obstacles[obstacleIndex++];
          expect(twin.x).toBe(arenaSize - placed.x - placed.width);
          expect([twin.y, twin.width, twin.height]).toEqual([placed.y, placed.width, placed.height]);
        } else {
          expect(Math.abs(placed.x + placed.width / 2 - arenaSize / 2)).toBeLessThanOrEqual(0.5);
        }
      }
      expect(obstacleIndex).toBe(layout.obstacles.length);
    }
  });

  /**
   * WHY: Every prop must block movement and LOS for hovering drones (z = 25), and must carry a
   * prop kind so the renderer can dress it. Unique ids keep the renderer signature stable.
   */
  it('tags every obstacle with a prop kind, unique id, and a height above hover altitude', () => {
    const layout = generateArenaLayout(deriveArenaSeed('mission-1765270000000-0'));
    const ids = new Set(layout.obstacles.map((obstacle) => obstacle.id));
    expect(ids.size).toBe(layout.obstacles.length);
    for (const obstacle of layout.obstacles) {
      expect(obstacle.propKind).toBeDefined();
      expect(obstacle.zHeight).toBe(ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT[obstacle.propKind!]);
      expect(obstacle.zHeight).toBeGreaterThan(25);
    }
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
    expect(getBoxSeparation(left, { ...left, id: 'overlap', x: 230 })).toBe(0);
    expect(findLayoutViolations([left, tooClose]).some((reason) => reason.includes('gap'))).toBe(true);
    expect(findLayoutViolations([left, diagonalOk])).toEqual([]);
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
    expect(findLayoutViolations([inEnemyBand]).some((reason) => reason.includes('spawn band'))).toBe(true);
    expect(findLayoutViolations([onWall]).some((reason) => reason.includes('side wall'))).toBe(true);
  });
});
