import { Injectable } from '@angular/core';
import type * as THREE from 'three';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { CombatEntity, CombatEvent, DamageType } from '../models/combat-model';
import { UnitVisualRig } from '../models/visual-rig-model';
import { ThreeModule, disposeObject3D } from '../utils/three-loader.utils';

interface TrailRecord {
  points: { x: number; y: number; z: number }[];
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshBasicMaterial;
  positions: Float32Array;
  colorHex: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  r: number;
  g: number;
  b: number;
}

interface ShieldShatterEffect {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  duration: number;
  baseRadius: number;
}

interface SlashArcEffect {
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  dirX: number;
  dirZ: number;
  age: number;
  duration: number;
  baseScale: number;
}

interface LightningBoltEffect {
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  age: number;
  duration: number;
}

export interface VfxShakeOffset {
  offsetX: number;
  offsetZ: number;
}

/**
 * Manages pooled 3D combat VFX attached to ThreeArenaRendererService's vfxGroup:
 * speed-reactive luminous ribbon trails, single-draw-call directional hit sparks,
 * glowing 3D crescent slash-arc hit meshes, translucent shattering shield domes,
 * and decaying micro-screenshake.
 */
@Injectable({ providedIn: 'root' })
export class ArenaVfxService {
  private THREE: ThreeModule | null = null;
  private vfxGroup: THREE.Group | null = null;

  private readonly trails = new Map<string, TrailRecord>();
  private readonly sparks: SparkParticle[] = [];
  private sparkLines: THREE.LineSegments | null = null;
  private sparkPositions: Float32Array | null = null;
  private sparkColors: Float32Array | null = null;
  private readonly shatters: ShieldShatterEffect[] = [];
  private readonly slashArcs: SlashArcEffect[] = [];
  private readonly lightningBolts: LightningBoltEffect[] = [];

  private lastProcessedSeq = 0;
  private lastProcessedEvent: CombatEvent | null = null;
  private shakeIntensity = 0;

  /**
   * Attaches pooled VFX structures to the active Three.js scene's vfxGroup.
   */
  public attach(THREE: ThreeModule, vfxGroup: THREE.Group): void {
    this.dispose();
    this.THREE = THREE;
    this.vfxGroup = vfxGroup;
    this.lastProcessedSeq = 0;
    this.shakeIntensity = 0;

    const poolSize = ARENA_3D_CONFIG.VFX.SPARK_POOL_SIZE;
    this.sparks.length = 0;
    for (let i = 0; i < poolSize; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        lifetime: ARENA_3D_CONFIG.VFX.SPARK_LIFETIME,
        r: 1,
        g: 1,
        b: 1
      });
    }

    this.sparkPositions = new Float32Array(poolSize * 2 * 3);
    this.sparkColors = new Float32Array(poolSize * 2 * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));
    const sparkMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.sparkLines = new THREE.LineSegments(sparkGeo, sparkMat);
    this.sparkLines.frustumCulled = false;
    vfxGroup.add(this.sparkLines);
  }

  /**
   * Resets event cursor and transient bursts between encounters without tearing down GPU buffers.
   */
  public resetSession(): void {
    this.lastProcessedSeq = 0;
    this.lastProcessedEvent = null;
    this.shakeIntensity = 0;

    for (const spark of this.sparks) {
      spark.active = false;
    }

    for (const record of this.trails.values()) {
      record.points.length = 0;
      record.geometry.setDrawRange(0, 0);
      record.mesh.visible = false;
    }

    for (const shatter of this.shatters) {
      this.vfxGroup?.remove(shatter.mesh);
      this.vfxGroup?.remove(shatter.ring);
      disposeObject3D(shatter.mesh);
      disposeObject3D(shatter.ring);
    }
    this.shatters.length = 0;

    for (const arc of this.slashArcs) {
      this.vfxGroup?.remove(arc.group);
      disposeObject3D(arc.group);
    }
    this.slashArcs.length = 0;

    this.clearLightningBolts();
  }

  /**
   * Processes newly emitted CombatEvents, updates velocity ribbons, hit sparks,
   * shield shatters, and returns the current decaying micro-screenshake offset.
   */
  public update(
    entities: CombatEntity[],
    entityRigs: ReadonlyMap<string, UnitVisualRig>,
    events: CombatEvent[],
    deltaTime: number,
    timeElapsed: number
  ): VfxShakeOffset {
    // Handle CombatStore.reset() which clears combatEvents to [] or restarts seq at 1
    if (events.length === 0) {
      if (this.lastProcessedSeq > 0) {
        this.resetSession();
      }
    } else {
      const latestEvent = events[events.length - 1];
      if (
        latestEvent.seq < this.lastProcessedSeq ||
        (latestEvent.seq === this.lastProcessedSeq &&
          this.lastProcessedEvent !== null &&
          latestEvent !== this.lastProcessedEvent)
      ) {
        this.resetSession();
      }
    }

    if (deltaTime <= 0) {
      return { offsetX: 0, offsetZ: 0 };
    }

    const dt = Math.min(0.1, Math.max(0.001, deltaTime));

    for (const event of events) {
      if (event.seq <= this.lastProcessedSeq) continue;
      this.lastProcessedSeq = event.seq;
      this.lastProcessedEvent = event;
      this.handleCombatEvent(event);
    }

    if (this.THREE && this.vfxGroup) {
      this.updateTrails(this.THREE, this.vfxGroup, entities, entityRigs);
      this.updateSparks(dt);
      this.updateShieldShatters(dt);
      this.updateSlashArcs(dt);
      this.updateLightningBolts(dt);
    }

    // Exponentially decay camera micro-screenshake
    this.shakeIntensity *= Math.exp(-ARENA_3D_CONFIG.VFX.SHAKE_DECAY_RATE * dt);
    if (this.shakeIntensity < 0.15) {
      this.shakeIntensity = 0;
      return { offsetX: 0, offsetZ: 0 };
    }

    const clamped = Math.min(ARENA_3D_CONFIG.VFX.MAX_SHAKE_OFFSET, this.shakeIntensity);
    return {
      offsetX: Math.sin(timeElapsed * 73.1) * clamped,
      offsetZ: Math.cos(timeElapsed * 59.7) * clamped
    };
  }

  /**
   * Exposes current active spark, shatter, slash-arc, and trail counts for deterministic unit tests.
   */
  public getDiagnostics(): {
    activeSparks: number;
    activeShatters: number;
    activeSlashArcs: number;
    activeLightningBolts: number;
    activeTrails: number;
    shakeIntensity: number;
  } {
    return {
      activeSparks: this.sparks.filter((s) => s.active).length,
      activeShatters: this.shatters.length,
      activeSlashArcs: this.slashArcs.length,
      activeLightningBolts: this.lightningBolts.length,
      activeTrails: this.trails.size,
      shakeIntensity: this.shakeIntensity
    };
  }

  /**
   * Releases all pooled ribbon, spark, slash-arc, and shield shatter WebGL geometries and materials.
   */
  public dispose(): void {
    for (const record of this.trails.values()) {
      this.vfxGroup?.remove(record.mesh);
      record.geometry.dispose();
      record.material.dispose();
    }
    this.trails.clear();

    for (const shatter of this.shatters) {
      this.vfxGroup?.remove(shatter.mesh);
      this.vfxGroup?.remove(shatter.ring);
      disposeObject3D(shatter.mesh);
      disposeObject3D(shatter.ring);
    }
    this.shatters.length = 0;

    for (const arc of this.slashArcs) {
      this.vfxGroup?.remove(arc.group);
      disposeObject3D(arc.group);
    }
    this.slashArcs.length = 0;

    this.clearLightningBolts();

    if (this.sparkLines) {
      this.vfxGroup?.remove(this.sparkLines);
      disposeObject3D(this.sparkLines);
      this.sparkLines = null;
    }

    this.sparks.length = 0;
    this.sparkPositions = null;
    this.sparkColors = null;
    this.THREE = null;
    this.vfxGroup = null;
    this.lastProcessedSeq = 0;
    this.lastProcessedEvent = null;
    this.shakeIntensity = 0;
  }

  private handleCombatEvent(event: CombatEvent): void {
    const vfx = ARENA_3D_CONFIG.VFX;
    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;

    switch (event.type) {
      case 'HIT': {
        const sparkCount = event.isCrit || event.isKineticRam ? 14 : 8;
        const hex = event.shieldAbsorbed
          ? ARENA_3D_CONFIG.PALETTE.SHIELD_HEX
          : this.getDamageHex(event.damageType);
        const worldX = event.x - half;
        const worldY = Math.max(12, event.z);
        const worldZ = event.y - half;
        this.spawnSparkBurst(
          worldX,
          worldY,
          worldZ,
          event.vx,
          event.vy,
          sparkCount,
          hex,
          event.isCrit ? 1.45 : 1.0
        );
        if (event.isMelee ?? event.targetType === 'ENEMY') {
          this.spawnSlashArc(
            worldX,
            Math.max(16, event.z),
            worldZ,
            event.vx,
            event.vy,
            hex,
            event.isCrit || event.isKineticRam
          );
        }
        if (event.isKineticRam) {
          this.shakeIntensity = Math.max(this.shakeIntensity, vfx.SHAKE_RAM_IMPULSE);
        } else if (event.isCrit) {
          this.shakeIntensity = Math.max(this.shakeIntensity, vfx.SHAKE_CRIT_IMPULSE);
        }
        break;
      }

      case 'SHIELD_BREAK': {
        this.spawnShieldShatter(
          event.x - half,
          Math.max(14, event.z),
          event.y - half,
          Math.max(12, event.radius)
        );
        this.spawnSparkBurst(
          event.x - half,
          Math.max(14, event.z),
          event.y - half,
          0,
          0,
          12,
          ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
          1.2
        );
        break;
      }

      case 'ARC_LASH': {
        this.spawnLightningBolt(
          event.fromX - half,
          Math.max(16, event.fromZ),
          event.fromY - half,
          event.toX - half,
          Math.max(14, event.toZ),
          event.toY - half
        );
        break;
      }

      case 'EMP_PULSE': {
        this.shakeIntensity = Math.max(this.shakeIntensity, vfx.SHAKE_EMP_IMPULSE);
        break;
      }

      case 'UNIT_DESTROYED': {
        const hex = event.entityType === 'ENEMY' ? 0xfb7185 : 0x22d3ee;
        this.spawnSparkBurst(
          event.x - half,
          Math.max(14, event.z),
          event.y - half,
          0,
          0,
          18,
          hex,
          1.6
        );
        this.shakeIntensity = Math.max(this.shakeIntensity, vfx.SHAKE_KILL_IMPULSE);
        break;
      }

      default:
        break;
    }
  }

  private getDamageHex(damageType: DamageType): number {
    return ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS[damageType] ?? 0x38bdf8;
  }

  private spawnSparkBurst(
    wx: number,
    wy: number,
    wz: number,
    impactVx: number,
    impactVy: number,
    count: number,
    hex: number,
    speedScale: number
  ): void {
    if (this.sparks.length === 0) return;

    const r = ((hex >> 16) & 0xff) / 255;
    const g = ((hex >> 8) & 0xff) / 255;
    const b = (hex & 0xff) / 255;

    const impactSpeed = Math.hypot(impactVx, impactVy);
    const hasDir = impactSpeed > 10;
    const baseAngle = hasDir ? Math.atan2(impactVy, impactVx) : 0;

    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const spark = this.sparks[i];
      if (spark.active) continue;

      const spread = hasDir
        ? baseAngle + ((spawned / Math.max(1, count - 1)) - 0.5) * 1.9 + (Math.random() - 0.5) * 0.4
        : (spawned / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const speed = (120 + Math.random() * 140) * speedScale;

      spark.active = true;
      spark.x = wx;
      spark.y = wy;
      spark.z = wz;
      spark.vx = Math.cos(spread) * speed;
      spark.vy = (40 + Math.random() * 90) * speedScale;
      spark.vz = Math.sin(spread) * speed;
      spark.age = 0;
      spark.lifetime = ARENA_3D_CONFIG.VFX.SPARK_LIFETIME * (0.75 + Math.random() * 0.5);
      spark.r = r;
      spark.g = g;
      spark.b = b;
      spawned++;
    }
  }

  private spawnShieldShatter(wx: number, wy: number, wz: number, radius: number): void {
    if (!this.THREE || !this.vfxGroup) return;
    const THREE = this.THREE;

    const shellGeo = new THREE.IcosahedronGeometry(radius * 1.5, 0);
    const shellMat = new THREE.MeshBasicMaterial({
      color: ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(shellGeo, shellMat);
    mesh.position.set(wx, wy, wz);

    const ringGeo = new THREE.TorusGeometry(radius * 1.4, 2.0, 6, 18);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(wx, wy, wz);

    this.vfxGroup.add(mesh, ring);
    this.shatters.push({
      mesh,
      ring,
      age: 0,
      duration: ARENA_3D_CONFIG.VFX.SHIELD_SHATTER_DURATION,
      baseRadius: radius
    });
  }

  private updateTrails(
    THREE: ThreeModule,
    vfxGroup: THREE.Group,
    entities: CombatEntity[],
    entityRigs: ReadonlyMap<string, UnitVisualRig>
  ): void {
    const maxPoints = ARENA_3D_CONFIG.VFX.TRAIL_POINTS;
    const liveIds = new Set<string>();

    for (const entity of entities) {
      if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') continue;
      const rig = entityRigs.get(entity.id);
      if (!rig) continue;

      liveIds.add(entity.id);
      const colorHex = this.getTrailColorHex(entity);
      let record = this.trails.get(entity.id);

      if (!record || record.colorHex !== colorHex) {
        if (record) {
          vfxGroup.remove(record.mesh);
          record.geometry.dispose();
          record.material.dispose();
        }
        record = this.createTrailRecord(THREE, colorHex, maxPoints);
        this.trails.set(entity.id, record);
        vfxGroup.add(record.mesh);
      }

      const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
      const anchorX = rig.root.position.x + rig.trailAnchor.position.x;
      const anchorY = rig.root.position.y + rig.trailAnchor.position.y;
      const anchorZ = rig.root.position.z + rig.trailAnchor.position.z;

      if (speed < ARENA_3D_CONFIG.VFX.TRAIL_MIN_SPEED) {
        if (record.points.length > 0) {
          record.points.shift();
        }
      } else {
        record.points.push({ x: anchorX, y: anchorY, z: anchorZ });
        if (record.points.length > maxPoints) {
          record.points.shift();
        }
      }

      if (record.points.length < 2) {
        record.geometry.setDrawRange(0, 0);
        record.mesh.visible = false;
        continue;
      }

      record.mesh.visible = true;
      const vfxCfg = ARENA_3D_CONFIG.VFX;
      let baseHalfWidth = vfxCfg.TRAIL_WIDTH_ENEMY * 0.5;
      if (entity.type === 'PLAYER') {
        const speedRatio = Math.min(1.35, speed / Math.max(1, entity.stats.maxSpeed));
        const isBoosted =
          entity.state === 'STRIKING' ||
          (entity.activeGambit != null && entity.activeGambit.remainingDuration > 0);
        const widthScale =
          (1 + speedRatio * vfxCfg.TRAIL_SPEED_WIDTH_BOOST) *
          (isBoosted ? vfxCfg.TRAIL_STRIKE_WIDTH_MULT : 1.0);
        baseHalfWidth = vfxCfg.TRAIL_WIDTH_PLAYER * 0.5 * widthScale;
        record.material.opacity = Math.min(
          0.92,
          isBoosted
            ? vfxCfg.TRAIL_BOOST_OPACITY
            : vfxCfg.TRAIL_BASE_OPACITY + Math.max(0, speedRatio - 0.5) * 0.28
        );
      } else {
        record.material.opacity = vfxCfg.TRAIL_BASE_OPACITY;
      }

      const positions = record.positions;
      const count = record.points.length;
      let writeIdx = 0;

      for (let i = 0; i < count - 1; i++) {
        const p0 = record.points[i];
        const p1 = record.points[i + 1];
        const dx = p1.x - p0.x;
        const dz = p1.z - p0.z;
        const segLen = Math.hypot(dx, dz) || 1;
        const perpX = -dz / segLen;
        const perpZ = dx / segLen;

        const w0 = baseHalfWidth * (i / (count - 1));
        const w1 = baseHalfWidth * ((i + 1) / (count - 1));

        const a0x = p0.x + perpX * w0;
        const a0z = p0.z + perpZ * w0;
        const b0x = p0.x - perpX * w0;
        const b0z = p0.z - perpZ * w0;

        const a1x = p1.x + perpX * w1;
        const a1z = p1.z + perpZ * w1;
        const b1x = p1.x - perpX * w1;
        const b1z = p1.z - perpZ * w1;

        // Triangle 1
        positions[writeIdx++] = a0x;
        positions[writeIdx++] = p0.y;
        positions[writeIdx++] = a0z;
        positions[writeIdx++] = b0x;
        positions[writeIdx++] = p0.y;
        positions[writeIdx++] = b0z;
        positions[writeIdx++] = a1x;
        positions[writeIdx++] = p1.y;
        positions[writeIdx++] = a1z;

        // Triangle 2
        positions[writeIdx++] = b0x;
        positions[writeIdx++] = p0.y;
        positions[writeIdx++] = b0z;
        positions[writeIdx++] = b1x;
        positions[writeIdx++] = p1.y;
        positions[writeIdx++] = b1z;
        positions[writeIdx++] = a1x;
        positions[writeIdx++] = p1.y;
        positions[writeIdx++] = a1z;
      }

      record.geometry.setDrawRange(0, (count - 1) * 6);
      (record.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    for (const [id, record] of this.trails.entries()) {
      if (!liveIds.has(id)) {
        vfxGroup.remove(record.mesh);
        record.geometry.dispose();
        record.material.dispose();
        this.trails.delete(id);
      }
    }
  }

  private createTrailRecord(
    THREE: ThreeModule,
    colorHex: number,
    maxPoints: number
  ): TrailRecord {
    const vertexCount = (maxPoints - 1) * 6;
    const positions = new Float32Array(vertexCount * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setDrawRange(0, 0);

    const material = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: ARENA_3D_CONFIG.VFX.TRAIL_BASE_OPACITY,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'vfx-trail';
    mesh.frustumCulled = false;
    return { points: [], mesh, geometry, material, positions, colorHex };
  }

  private getTrailColorHex(entity: CombatEntity): number {
    if (entity.type === 'PLAYER') {
      if ((entity.chaosTimer ?? 0) > 0) {
        return ARENA_3D_CONFIG.PALETTE.CHAOS_HEX;
      }
      return (
        ARENA_3D_CONFIG.PALETTE.ROLES[entity.squadRole ?? 'SOLO'] ??
        ARENA_3D_CONFIG.PALETTE.ROLES.SOLO
      );
    }
    const archetype = entity.archetype ?? 'GUARDIAN_UNIT';
    return (
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES[archetype]?.accent ??
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES.GUARDIAN_UNIT.accent
    );
  }

  private updateSparks(dt: number): void {
    if (!this.sparkLines || !this.sparkPositions || !this.sparkColors) return;

    const positions = this.sparkPositions;
    const colors = this.sparkColors;
    const drag = Math.exp(-4.5 * dt);

    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      const base = i * 6;

      if (!spark.active) {
        positions[base] = 0;
        positions[base + 1] = -9999;
        positions[base + 2] = 0;
        positions[base + 3] = 0;
        positions[base + 4] = -9999;
        positions[base + 5] = 0;
        continue;
      }

      spark.age += dt;
      if (spark.age >= spark.lifetime) {
        spark.active = false;
        positions[base + 1] = -9999;
        positions[base + 4] = -9999;
        continue;
      }

      spark.x += spark.vx * dt;
      spark.y = Math.max(1, spark.y + spark.vy * dt);
      spark.z += spark.vz * dt;
      spark.vx *= drag;
      spark.vy -= 260 * dt;
      spark.vz *= drag;

      const fade = 1 - spark.age / spark.lifetime;
      const tailScale = 0.045;

      positions[base] = spark.x;
      positions[base + 1] = spark.y;
      positions[base + 2] = spark.z;
      positions[base + 3] = spark.x - spark.vx * tailScale;
      positions[base + 4] = Math.max(1, spark.y - spark.vy * tailScale);
      positions[base + 5] = spark.z - spark.vz * tailScale;

      colors[base] = spark.r * fade;
      colors[base + 1] = spark.g * fade;
      colors[base + 2] = spark.b * fade;
      colors[base + 3] = spark.r * fade * 0.25;
      colors[base + 4] = spark.g * fade * 0.25;
      colors[base + 5] = spark.b * fade * 0.25;
    }

    (this.sparkLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkLines.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateShieldShatters(dt: number): void {
    for (let i = this.shatters.length - 1; i >= 0; i--) {
      const shatter = this.shatters[i];
      shatter.age += dt;
      const progress = Math.min(1, shatter.age / shatter.duration);

      if (progress >= 1) {
        this.vfxGroup?.remove(shatter.mesh);
        this.vfxGroup?.remove(shatter.ring);
        disposeObject3D(shatter.mesh);
        disposeObject3D(shatter.ring);
        this.shatters.splice(i, 1);
        continue;
      }

      const scale = 1 + progress * 1.15;
      const alpha = 1 - progress;
      shatter.mesh.scale.setScalar(scale);
      shatter.mesh.rotation.y += dt * 4.5;
      shatter.mesh.rotation.x += dt * 2.8;
      (shatter.mesh.material as THREE.MeshBasicMaterial).opacity = alpha * 0.85;

      shatter.ring.scale.setScalar(1 + progress * 1.45);
      (shatter.ring.material as THREE.MeshBasicMaterial).opacity = alpha * 0.75;
    }
  }

  /**
   * Spawns a glowing dual-layer 3D crescent slash-arc aligned to impact velocity across a struck target.
   */
  private spawnSlashArc(
    wx: number,
    wy: number,
    wz: number,
    impactVx: number,
    impactVy: number,
    hex: number,
    isHeavy: boolean
  ): void {
    if (!this.THREE || !this.vfxGroup) return;
    const THREE = this.THREE;
    const baseRadius = ARENA_3D_CONFIG.VFX.SLASH_ARC_BASE_RADIUS;
    const speed = Math.hypot(impactVx, impactVy);
    const dirX = speed > 1 ? impactVx / speed : 1;
    const dirZ = speed > 1 ? impactVy / speed : 0;
    const impactAngle = Math.atan2(dirZ, dirX);

    const group = new THREE.Group();
    group.position.set(wx, wy, wz);
    group.rotation.order = 'YXZ';
    group.rotation.y = -impactAngle;
    group.rotation.x = 0.28;

    const outerGeo = new THREE.RingGeometry(
      baseRadius * 0.56,
      baseRadius * 1.18,
      16,
      1,
      -Math.PI * 0.52,
      Math.PI * 1.04
    );
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    group.add(new THREE.Mesh(outerGeo, outerMat));

    const innerGeo = new THREE.RingGeometry(
      baseRadius * 0.8,
      baseRadius * 0.98,
      16,
      1,
      -Math.PI * 0.46,
      Math.PI * 0.92
    );
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.y = 0.8;
    group.add(innerMesh);

    const baseScale = isHeavy ? 1.38 : 1.0;
    group.scale.setScalar(baseScale * 0.72);
    this.vfxGroup.add(group);

    this.slashArcs.push({
      group,
      outerMat,
      innerMat,
      dirX,
      dirZ,
      age: 0,
      duration: ARENA_3D_CONFIG.VFX.SLASH_ARC_DURATION,
      baseScale
    });
  }

  private updateSlashArcs(dt: number): void {
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const arc = this.slashArcs[i];
      arc.age += dt;
      const progress = Math.min(1, arc.age / arc.duration);

      if (progress >= 1) {
        this.vfxGroup?.remove(arc.group);
        disposeObject3D(arc.group);
        this.slashArcs.splice(i, 1);
        continue;
      }

      arc.group.position.x += arc.dirX * 55 * dt;
      arc.group.position.z += arc.dirZ * 55 * dt;
      arc.group.scale.setScalar(arc.baseScale * (0.72 + progress * 0.82));
      arc.group.rotation.y += dt * 2.6;

      const fade = Math.pow(1 - progress, 1.4);
      arc.outerMat.opacity = fade * 0.92;
      arc.innerMat.opacity = fade * 0.96;
    }
  }

  /**
   * Draws the EMP Warden's Arc Lash as a jagged additive polyline so players can read which drone
   * is being zapped; hitscan damage has no projectile to show otherwise. Interior points get a
   * random lateral offset each spawn so repeated lashes flicker instead of drawing a static beam.
   */
  private spawnLightningBolt(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number
  ): void {
    if (!this.THREE || !this.vfxGroup) return;
    const THREE = this.THREE;
    const vfx = ARENA_3D_CONFIG.VFX;
    const segments = vfx.ARC_LASH_SEGMENTS;
    const spanX = toX - fromX;
    const spanZ = toZ - fromZ;
    const spanLength = Math.hypot(spanX, spanZ);
    const normalX = spanLength > 1e-6 ? -spanZ / spanLength : 0;
    const normalZ = spanLength > 1e-6 ? spanX / spanLength : 0;

    const positions = new Float32Array((segments + 1) * 3);
    for (let pointIndex = 0; pointIndex <= segments; pointIndex++) {
      const progress = pointIndex / segments;
      const isEndpoint = pointIndex === 0 || pointIndex === segments;
      const lateralOffset = isEndpoint ? 0 : (Math.random() * 2 - 1) * vfx.ARC_LASH_JITTER;
      const verticalOffset = isEndpoint ? 0 : (Math.random() * 2 - 1) * vfx.ARC_LASH_JITTER * 0.5;
      positions[pointIndex * 3] = fromX + spanX * progress + normalX * lateralOffset;
      positions[pointIndex * 3 + 1] = fromY + (toY - fromY) * progress + verticalOffset;
      positions[pointIndex * 3 + 2] = fromZ + spanZ * progress + normalZ * lateralOffset;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: vfx.ARC_LASH_HEX,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    this.vfxGroup.add(line);
    this.lightningBolts.push({ line, material, age: 0, duration: vfx.ARC_LASH_DURATION });
  }

  /**
   * Fades Arc Lash bolts linearly and disposes them once expired.
   */
  private updateLightningBolts(dt: number): void {
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const bolt = this.lightningBolts[i];
      bolt.age += dt;
      if (bolt.age >= bolt.duration) {
        this.vfxGroup?.remove(bolt.line);
        disposeObject3D(bolt.line);
        this.lightningBolts.splice(i, 1);
        continue;
      }
      bolt.material.opacity = 1 - bolt.age / bolt.duration;
    }
  }

  /**
   * Removes and disposes every live Arc Lash bolt (session reset and teardown).
   */
  private clearLightningBolts(): void {
    for (const bolt of this.lightningBolts) {
      this.vfxGroup?.remove(bolt.line);
      disposeObject3D(bolt.line);
    }
    this.lightningBolts.length = 0;
  }
}
