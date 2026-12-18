import type * as THREE from 'three';

/** Segment counts of the pulse torus. Kept as constants so the in-place rewrite matches the geometry. */
export const PULSE_TORUS_RADIAL_SEGMENTS = 8;
export const PULSE_TORUS_TUBULAR_SEGMENTS = 32;
/** Points per tether curve; `QuadraticBezierCurve3.getPoints(10)` returned 11 points. */
export const TETHER_CURVE_DIVISIONS = 10;

/**
 * Fixed-size-on-demand pool of scene objects that are shown or hidden, never created or destroyed per frame.
 *
 * WHY: building and disposing geometry and materials every frame makes Three.js destroy and relink
 * its shader program each frame and re-upload buffers (measured in docs/research/effects-performance-2026-12.md).
 * Pooled objects keep their GPU resources alive, so steady-state frames allocate and upload nothing.
 */
export class ArenaObjectPool<T extends THREE.Object3D> {
  private readonly items: T[] = [];
  private cursor = 0;

  /**
   * @param parent Group the pooled objects live in.
   * @param create Factory called only when the pool must grow past its high-water mark.
   */
  constructor(
    private readonly parent: THREE.Object3D,
    private readonly create: () => T
  ) {}

  /** Number of objects ever created; stays constant once the pool has seen its peak demand. */
  public get size(): number {
    return this.items.length;
  }

  /** Starts a frame: every object becomes available again. */
  public beginFrame(): void {
    this.cursor = 0;
  }

  /**
   * Returns the next object for this frame, visible and ready to be positioned.
   * Creates a new object only above the previous peak.
   */
  public acquire(): T {
    let item = this.items[this.cursor];
    if (!item) {
      item = this.create();
      this.items.push(item);
      this.parent.add(item);
    }
    this.cursor += 1;
    item.visible = true;
    return item;
  }

  /** Ends a frame: hides every object that was not acquired. */
  public endFrame(): void {
    for (let index = this.cursor; index < this.items.length; index++) {
      this.items[index].visible = false;
    }
  }
}

/**
 * Rewrites a pulse torus in place to the given major radius and tube thickness.
 *
 * WHY: the pulse tube thins as the pulse fades (`max(1.5, 4.5 * alpha)`), so a scaled unit torus would change
 * the look. Rewriting the existing position buffer reproduces `new TorusGeometry(radius, tube, 8, 32)`
 * followed by `rotateX(PI / 2)` exactly, with no allocation and no new GPU buffer.
 * Normals depend only on the angles, so they never change.
 */
export function updatePulseTorusPositions(
  geometry: THREE.BufferGeometry,
  radius: number,
  tube: number
): void {
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const array = positions.array as Float32Array;
  let offset = 0;
  for (let radial = 0; radial <= PULSE_TORUS_RADIAL_SEGMENTS; radial++) {
    const tubeAngle = (radial / PULSE_TORUS_RADIAL_SEGMENTS) * Math.PI * 2;
    const ringRadius = radius + tube * Math.cos(tubeAngle);
    const height = -tube * Math.sin(tubeAngle);
    for (let tubular = 0; tubular <= PULSE_TORUS_TUBULAR_SEGMENTS; tubular++) {
      const sweepAngle = (tubular / PULSE_TORUS_TUBULAR_SEGMENTS) * Math.PI * 2;
      array[offset] = ringRadius * Math.cos(sweepAngle);
      array[offset + 1] = height;
      array[offset + 2] = ringRadius * Math.sin(sweepAngle);
      offset += 3;
    }
  }
  positions.needsUpdate = true;
}

/**
 * Writes the sampled points of a quadratic Bezier curve into a position buffer, without allocating.
 *
 * WHY: replaces `new QuadraticBezierCurve3(...).getPoints(10)` per tether per frame. The result is
 * identical: points at t = i / TETHER_CURVE_DIVISIONS.
 */
export function writeQuadraticBezierPoints(
  target: Float32Array,
  startX: number,
  startY: number,
  startZ: number,
  controlX: number,
  controlY: number,
  controlZ: number,
  endX: number,
  endY: number,
  endZ: number
): void {
  for (let index = 0; index <= TETHER_CURVE_DIVISIONS; index++) {
    const t = index / TETHER_CURVE_DIVISIONS;
    const inverse = 1 - t;
    const startWeight = inverse * inverse;
    const controlWeight = 2 * inverse * t;
    const endWeight = t * t;
    target[index * 3] = startWeight * startX + controlWeight * controlX + endWeight * endX;
    target[index * 3 + 1] = startWeight * startY + controlWeight * controlY + endWeight * endY;
    target[index * 3 + 2] = startWeight * startZ + controlWeight * controlZ + endWeight * endZ;
  }
}
