import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ArenaObjectPool,
  PULSE_TORUS_RADIAL_SEGMENTS,
  PULSE_TORUS_TUBULAR_SEGMENTS,
  TETHER_CURVE_DIVISIONS,
  updatePulseTorusPositions,
  writeQuadraticBezierPoints
} from './arena-effect-pools.utils';

function buildReferenceTorus(radius: number, tube: number): Float32Array {
  const geometry = new THREE.TorusGeometry(
    radius,
    tube,
    PULSE_TORUS_RADIAL_SEGMENTS,
    PULSE_TORUS_TUBULAR_SEGMENTS
  );
  geometry.rotateX(Math.PI / 2);
  return geometry.getAttribute('position').array as Float32Array;
}

describe('arena effect pools', () => {
  /**
   * WHY: the pulse used to rebuild a TorusGeometry every frame. The pooled version rewrites one buffer in
   * place; if its math drifts from Three.js, the Warden pulse would look different after the optimization.
   */
  it('rewrites the pulse torus exactly like a freshly built TorusGeometry', () => {
    const geometry = new THREE.TorusGeometry(
      1,
      1,
      PULSE_TORUS_RADIAL_SEGMENTS,
      PULSE_TORUS_TUBULAR_SEGMENTS
    );
    geometry.rotateX(Math.PI / 2);
    const cases: Array<[number, number]> = [
      [4, 4.5],
      [75, 3],
      [150, 1.5],
      [1e6, 1.5],
      [4, 1.5]
    ];
    for (const [radius, tube] of cases) {
      updatePulseTorusPositions(geometry, radius, tube);
      const expected = buildReferenceTorus(radius, tube);
      const actual = geometry.getAttribute('position').array as Float32Array;
      expect(actual.length).toBe(expected.length);
      for (let index = 0; index < expected.length; index++) {
        expect(Math.abs(actual[index] - expected[index])).toBeLessThanOrEqual(
          1e-5 * Math.max(1, Math.abs(expected[index]))
        );
      }
    }
  });

  /**
   * WHY: the in-place rewrite must flag the buffer for upload, or the GPU keeps drawing the previous frame's ring.
   */
  it('marks the torus position buffer for upload', () => {
    const geometry = new THREE.TorusGeometry(1, 1, 8, 32);
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    const version = attribute.version;
    updatePulseTorusPositions(geometry, 50, 2);
    expect(attribute.version).toBe(version + 1);
  });

  /**
   * WHY: tethers replaced `QuadraticBezierCurve3.getPoints(10)` with a hand-written sampler. Coincident and
   * far-apart endpoints are the cases most likely to expose a weighting mistake.
   */
  it('samples the tether Bezier like QuadraticBezierCurve3.getPoints', () => {
    const cases = [
      [0, 8, 0, 100, 8, 100],
      [-400, 25, 300, 380, 8, -390],
      [5, 8, 5, 5, 8, 5]
    ];
    for (const [sx, sy, sz, ex, ey, ez] of cases) {
      const start = new THREE.Vector3(sx, sy, sz);
      const end = new THREE.Vector3(ex, ey, ez);
      const control = start.clone().lerp(end, 0.5);
      control.y += 10;
      const reference = new THREE.QuadraticBezierCurve3(start, control, end).getPoints(TETHER_CURVE_DIVISIONS);
      const target = new Float32Array((TETHER_CURVE_DIVISIONS + 1) * 3);
      writeQuadraticBezierPoints(target, sx, sy, sz, control.x, control.y, control.z, ex, ey, ez);
      expect(reference).toHaveLength(TETHER_CURVE_DIVISIONS + 1);
      reference.forEach((point, index) => {
        expect(target[index * 3]).toBeCloseTo(point.x, 3);
        expect(target[index * 3 + 1]).toBeCloseTo(point.y, 3);
        expect(target[index * 3 + 2]).toBeCloseTo(point.z, 3);
      });
    }
  });

  /**
   * WHY: the whole point of the pool is zero creation in steady state. If a frame at the same demand creates
   * another object, the per-frame GPU churn this change removes would come back.
   */
  it('creates objects only above the previous peak and hides unused ones', () => {
    const parent = new THREE.Group();
    let created = 0;
    const pool = new ArenaObjectPool(parent, () => {
      created += 1;
      return new THREE.Object3D();
    });

    pool.beginFrame();
    pool.acquire();
    pool.acquire();
    pool.acquire();
    pool.endFrame();
    expect(created).toBe(3);

    for (let frame = 0; frame < 100; frame++) {
      pool.beginFrame();
      pool.acquire();
      pool.acquire();
      pool.endFrame();
    }
    expect(created).toBe(3);
    expect(pool.size).toBe(3);
    expect(parent.children.filter((child) => child.visible)).toHaveLength(2);

    pool.beginFrame();
    pool.endFrame();
    expect(parent.children.every((child) => !child.visible)).toBe(true);

    pool.beginFrame();
    for (let count = 0; count < 5; count++) pool.acquire();
    pool.endFrame();
    expect(created).toBe(5);
    expect(parent.children.every((child) => child.visible)).toBe(true);
  });
});
