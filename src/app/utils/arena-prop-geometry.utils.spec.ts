import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ARENA_LAYOUT_CONFIG, ARENA_SKELETONS, ARENA_TEMPLATE_ORDER } from '../constants/arena-layout-config';
import { AABB, ArenaPropKind } from '../models/combat-model';
import { generateArenaLayout } from './arena-layout.utils';
import { createBeveledBoxGeometry, getArenaPropParts } from './arena-prop-geometry.utils';

const EPSILON = 1e-6;

function expectPartsInsideFootprint(obstacle: AABB): void {
  for (const part of getArenaPropParts(obstacle)) {
    expect(part.x).toBeGreaterThanOrEqual(obstacle.x - EPSILON);
    expect(part.y).toBeGreaterThanOrEqual(obstacle.y - EPSILON);
    expect(part.x + part.width).toBeLessThanOrEqual(obstacle.x + obstacle.width + EPSILON);
    expect(part.y + part.depth).toBeLessThanOrEqual(obstacle.y + obstacle.height + EPSILON);
    expect(part.baseHeight).toBeGreaterThanOrEqual(0);
    expect(part.baseHeight + part.height).toBeLessThanOrEqual(obstacle.zHeight + EPSILON);
    expect(part.width).toBeGreaterThan(0);
    expect(part.depth).toBeGreaterThan(0);
    expect(part.height).toBeGreaterThan(0);
  }
}

describe('arena-prop-geometry.utils', () => {
  /**
   * WHY: Cover must look exactly as big as it physically is. A crate module or pylon strip poking
   * past the AABB would show drones clipping through visible geometry, or hide a passable gap.
   */
  it('keeps every prop part inside its obstacle footprint and below zHeight across seeds', () => {
    for (const templateId of ARENA_TEMPLATE_ORDER) {
      for (const recipe of ARENA_SKELETONS[templateId]) {
        for (const propKind of Object.keys(ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT) as ArenaPropKind[]) {
          expectPartsInsideFootprint({
            id: 'skeleton',
            ...recipe,
            zHeight: ARENA_LAYOUT_CONFIG.PROP_Z_HEIGHT[propKind],
            propKind
          });
        }
      }
    }
    for (let seed = 0; seed < 300; seed++) {
      generateArenaLayout(seed * 104729 + 7).obstacles.forEach(expectPartsInsideFootprint);
    }
    // 300 generated layouts take ~1.6 s alone but passed 5 s on a loaded CI runner running specs in parallel (PR 34 CI, twice), so the default timeout is too tight.
  }, 30_000);

  /**
   * WHY: Each prop family needs a readable silhouette. Pylons carry glowing strips, long crates
   * split into several modules, and pillars show a snapped top fragment above the base.
   */
  it('builds distinct compound silhouettes per prop kind', () => {
    const base = { x: 200, y: 200, zHeight: 60 };
    const pylon = getArenaPropParts({ ...base, id: 'p', width: 40, height: 40, propKind: 'ZENITH_PYLON' });
    const crate = getArenaPropParts({ ...base, id: 'c', width: 44, height: 170, propKind: 'INDUSTRIAL_CRATE' });
    const pillar = getArenaPropParts({ ...base, id: 'r', width: 60, height: 60, propKind: 'RUINED_PILLAR' });

    expect(pylon.filter((part) => part.role === 'ACCENT').length).toBe(5);
    expect(crate.filter((part) => part.role === 'BODY').length).toBe(4);
    const pillarBodies = pillar.filter((part) => part.role === 'BODY');
    expect(pillarBodies.length).toBe(2);
    expect(pillarBodies[1].width).toBeLessThan(pillarBodies[0].width);
    expect(pillarBodies[1].baseHeight).toBeGreaterThan(0);

    const vehicle = getArenaPropParts({ ...base, id: 'v', width: 40, height: 80, zHeight: 36, propKind: 'WRECKED_VEHICLE' });
    const rack = getArenaPropParts({ ...base, id: 's', width: 44, height: 44, zHeight: 64, propKind: 'SERVER_RACK' });
    const fence = getArenaPropParts({ ...base, id: 'f', width: 150, height: 40, zHeight: 40, propKind: 'BARRIER_FENCE' });
    const [chassis, cabin] = vehicle;
    expect(cabin.baseHeight).toBeCloseTo(chassis.height);
    expect(cabin.height).toBeLessThan(80);
    expect(rack.filter((part) => part.role === 'ACCENT').length).toBeGreaterThanOrEqual(8);
    expect(fence.filter((part) => part.role === 'BODY').length).toBeGreaterThanOrEqual(7);
  });

  /**
   * WHY: Plain obstacles (tests, legacy fixtures) carry no propKind and must still render as one
   * full-height block, so cover never silently disappears.
   */
  it('falls back to a single full-height block for obstacles without a prop kind', () => {
    const plain: AABB = { id: 'plain', x: 10, y: 20, width: 30, height: 40, zHeight: 50 };
    expect(getArenaPropParts(plain)).toEqual([
      { role: 'BODY', x: 10, y: 20, width: 30, depth: 40, baseHeight: 0, height: 50, beveled: false }
    ]);
  });

  /**
   * WHY: ExtrudeGeometry grows the shape by bevelSize and the depth by bevelThickness on both
   * ends. If that growth were not pre-shrunk, beveled hulls would exceed their footprint by a few
   * units and float below the floor. Checked against real Three.js geometry bounds.
   */
  it.each([
    [40, 40, 72, 2.5],
    [44, 170, 44, 2.5],
    [6, 6, 4, 2.5]
  ])('beveled %sx%s box (height %s) matches its exact bounds', (width, depth, height, bevel) => {
    const geometry = createBeveledBoxGeometry(THREE, width, depth, height, bevel);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-width / 2);
    expect(box.max.x).toBeCloseTo(width / 2);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(height);
    expect(box.max.z - box.min.z).toBeCloseTo(depth);
    geometry.dispose();
  });

  /**
   * WHY: Mirrored flanks should look mirrored. A parity-based corner pick made twins with even
   * widths snap on the same side, so one flank's pillars read differently from the other's.
   */
  it('breaks mirrored pillar twins as mirror images facing the arena center', () => {
    const left: AABB = { id: 'l', x: 130, y: 200, width: 70, height: 70, zHeight: 58, propKind: 'RUINED_PILLAR' };
    const right: AABB = { ...left, id: 'r', x: 800 - left.x - left.width };
    const leftFragment = getArenaPropParts(left)[2];
    const rightFragment = getArenaPropParts(right)[2];

    expect(leftFragment.x + leftFragment.width).toBeCloseTo(left.x + left.width);
    expect(rightFragment.x).toBeCloseTo(right.x);
    expect(rightFragment.x).toBeCloseTo(800 - leftFragment.x - leftFragment.width);
    expect(leftFragment.y).toBeCloseTo(rightFragment.y);
    expect(leftFragment.y + leftFragment.depth).toBeCloseTo(left.y + left.height);
  });
});
