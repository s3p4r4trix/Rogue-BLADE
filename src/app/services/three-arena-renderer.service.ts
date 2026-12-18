import { Injectable, inject } from '@angular/core';
import type * as THREE from 'three';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB, CombatEntity, Projectile, PulseEffect } from '../models/combat-model';
import { ArenaRenderFrame, CameraMode, UnitVisualRig } from '../models/visual-rig-model';
import { createBeveledBoxGeometry, getArenaPropParts } from '../utils/arena-prop-geometry.utils';
import {
  ArenaObjectPool,
  PULSE_TORUS_RADIAL_SEGMENTS,
  PULSE_TORUS_TUBULAR_SEGMENTS,
  TETHER_CURVE_DIVISIONS,
  updatePulseTorusPositions,
  writeQuadraticBezierPoints
} from '../utils/arena-effect-pools.utils';
import { ThreeModule, disposeObject3D, isWebGLAvailable, loadThreeModule } from '../utils/three-loader.utils';
import { VectorMath } from '../utils/vector-math.utils';
import {
  UnitMeshFactoryService,
  getVisualProfileKey,
  resolveEntityVisualProfile
} from './unit-mesh-factory.service';
import { ArenaVfxService } from './arena-vfx.service';

export interface ActiveTetherPair {
  slave: CombatEntity;
  master: CombatEntity;
}

/**
 * Pure domain filter returning active SLAVE -> MASTER pairs eligible for amber command tethers.
 * Hides tethers when either unit is destroyed, WITHDRAWN, or the SLAVE is in Chaos Mode.
 */
export function getActiveTetherPairs(entities: CombatEntity[]): ActiveTetherPair[] {
  const activeById = new Map<string, CombatEntity>();
  for (const entity of entities) {
    if (entity.type === 'PLAYER' && entity.stats.hp > 0 && entity.state !== 'WITHDRAWN') {
      activeById.set(entity.id, entity);
    }
  }

  const pairs: ActiveTetherPair[] = [];
  for (const entity of entities) {
    if (
      entity.type !== 'PLAYER' ||
      entity.squadRole !== 'SLAVE' ||
      !entity.masterId ||
      entity.stats.hp <= 0 ||
      entity.state === 'WITHDRAWN' ||
      (entity.chaosTimer ?? 0) > 0
    ) {
      continue;
    }

    const master = activeById.get(entity.masterId);
    if (master) {
      pairs.push({ slave: entity, master });
    }
  }

  return pairs;
}

/**
 * Lazy-loaded Three.js 3/4 isometric diorama renderer for the 800x800 combat arena.
 * Provides full WebGL resource disposal, smooth ISO/TOP orthographic camera switching,
 * 3D status cues, toggleable tactical overlays, and graceful no-op fallback when WebGL is absent.
 */
@Injectable({ providedIn: 'root' })
export class ThreeArenaRendererService {
  private readonly meshFactory = inject(UnitMeshFactoryService);
  private readonly vfxService = inject(ArenaVfxService);

  private THREE: ThreeModule | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;

  private obstacleGroup: THREE.Group | null = null;
  private entityGroup: THREE.Group | null = null;
  private tetherGroup: THREE.Group | null = null;
  private projectileGroup: THREE.Group | null = null;
  private pulseGroup: THREE.Group | null = null;
  private overlayGroup: THREE.Group | null = null;
  private vfxGroup: THREE.Group | null = null;

  private readonly entityRigs = new Map<string, UnitVisualRig>();
  private obstacleSignature = '';

  /**
   * Pooled per-frame effects. WHY: creating and disposing geometry and materials every frame made Three.js
   * relink a shader and re-upload buffers on every frame with a projectile or pulse (core_mechanics.md 8.20).
   */
  private pulsePool: ArenaObjectPool<THREE.Group> | null = null;
  private projectileCapsulePool: ArenaObjectPool<THREE.Mesh> | null = null;
  private projectileOctahedronPool: ArenaObjectPool<THREE.Mesh> | null = null;
  private tetherPool: ArenaObjectPool<THREE.Line> | null = null;
  private projectileMaterials: Record<'ENERGY' | 'SLASHING' | 'KINETIC', THREE.MeshBasicMaterial> | null = null;
  private tetherScratch = new Float32Array(0);
  /** Stalker lock lines (core_mechanics 6.10.1b); always on, so they are not part of the toggleable overlays. */
  private stalkerLockPool: ArenaObjectPool<THREE.Line> | null = null;
  private initToken = 0;
  private aspect = 1;
  private currentFrustumHalfSize: number = ARENA_3D_CONFIG.CAMERA.ISO_FRUSTUM_HALF_SIZE;
  private cameraShakeX = 0;
  private cameraShakeZ = 0;
  private viewportWidth = 800;
  private viewportHeight = 800;

  /**
   * Returns true once WebGL context, Three.js scene, and orthographic camera are active.
   */
  public isActive(): boolean {
    return this.renderer !== null && this.scene !== null && this.camera !== null && this.THREE !== null;
  }

  /**
   * Exposes initialized Three.js scene hooks for ArenaVfxService coordination.
   */
  public getVfxContext(): {
    THREE: ThreeModule;
    vfxGroup: THREE.Group;
    entityRigs: ReadonlyMap<string, UnitVisualRig>;
  } | null {
    if (!this.THREE || !this.vfxGroup) return null;
    return {
      THREE: this.THREE,
      vfxGroup: this.vfxGroup,
      entityRigs: this.entityRigs
    };
  }

  /**
   * Clears transient VFX bursts, trails, and camera shake between combat encounters without
   * tearing down the WebGL context or static floor/monolith geometry.
   */
  public resetSession(): void {
    this.vfxService.resetSession();
    this.cameraShakeX = 0;
    this.cameraShakeZ = 0;
  }

  /**
   * Applies transient camera shake offset in world units (driven by ArenaVfxService).
   */
  public setCameraShakeOffset(offsetX: number, offsetZ: number): void {
    this.cameraShakeX = offsetX;
    this.cameraShakeZ = offsetZ;
  }

  /**
   * Projects a simulation position (0..800, 0..800, z) into normalized [0..1, 0..1] viewport coordinates
   * for crisp projected HUD callout pops (e.g. brief Gambit triggers).
   */
  public projectSimToViewport(simX: number, simY: number, simZ: number): { x: number; y: number } | null {
    if (!this.THREE || !this.camera) return null;
    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    const vec = new this.THREE.Vector3(simX - half, simZ, simY - half);
    vec.project(this.camera);
    return {
      x: (vec.x * 0.5 + 0.5) * 100,
      y: (-vec.y * 0.5 + 0.5) * 100
    };
  }

  /**
   * Lazily imports Three.js and binds a WebGL diorama to the provided canvas.
   * Returns false cleanly (without throwing) when WebGL is unavailable in unit tests or headless environments.
   */
  public async init(
    canvas: HTMLCanvasElement,
    initialMode: CameraMode = 'ISO'
  ): Promise<boolean> {
    this.dispose();
    const myToken = ++this.initToken;

    if (!isWebGLAvailable(canvas)) {
      return false;
    }

    try {
      const THREE = await loadThreeModule();
      if (myToken !== this.initToken) {
        return false;
      }

      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, ARENA_3D_CONFIG.SCENE.MAX_DEVICE_PIXEL_RATIO)
      );

      const width = Math.max(1, canvas.clientWidth || canvas.width || 800);
      const height = Math.max(1, canvas.clientHeight || canvas.height || 800);
      this.viewportWidth = width;
      this.viewportHeight = height;
      this.aspect = width / height;
      renderer.setSize(width, height, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(ARENA_3D_CONFIG.SCENE.BACKGROUND_HEX);

      const frustum =
        initialMode === 'TOP'
          ? ARENA_3D_CONFIG.CAMERA.TOP_FRUSTUM_HALF_SIZE
          : ARENA_3D_CONFIG.CAMERA.ISO_FRUSTUM_HALF_SIZE;
      this.currentFrustumHalfSize = frustum;

      const camera = new THREE.OrthographicCamera(
        -frustum * this.aspect,
        frustum * this.aspect,
        frustum,
        -frustum,
        ARENA_3D_CONFIG.CAMERA.NEAR_PLANE,
        ARENA_3D_CONFIG.CAMERA.FAR_PLANE
      );

      const preset =
        initialMode === 'TOP'
          ? ARENA_3D_CONFIG.CAMERA.TOP_POSITION
          : ARENA_3D_CONFIG.CAMERA.ISO_POSITION;
      camera.position.set(preset.x, preset.y, preset.z);
      camera.lookAt(0, 0, 0);

      this.setupLighting(THREE, scene);
      this.setupArenaFloor(THREE, scene);

      this.obstacleGroup = new THREE.Group();
      this.entityGroup = new THREE.Group();
      this.tetherGroup = new THREE.Group();
      this.projectileGroup = new THREE.Group();
      this.pulseGroup = new THREE.Group();
      this.overlayGroup = new THREE.Group();
      this.vfxGroup = new THREE.Group();

      scene.add(
        this.obstacleGroup,
        this.tetherGroup,
        this.entityGroup,
        this.projectileGroup,
        this.pulseGroup,
        this.overlayGroup,
        this.vfxGroup
      );

      this.createEffectPools(THREE);

      this.THREE = THREE;
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.vfxService.attach(THREE, this.vfxGroup);
      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  /**
   * Resizes the WebGL viewport and updates orthographic camera bounds without stretching.
   */
  public resize(width: number, height: number): void {
    if (!this.renderer || !this.camera || width <= 0 || height <= 0) return;
    if (width === this.viewportWidth && height === this.viewportHeight) return;

    this.viewportWidth = width;
    this.viewportHeight = height;
    this.aspect = width / height;
    this.renderer.setSize(width, height, false);
    this.updateCameraFrustum(this.currentFrustumHalfSize);
  }

  /**
   * Synchronizes all entities, extruded monoliths, tethers, projectiles, EMP waves, and overlays,
   * then renders one frame. Safely no-ops when WebGL is inactive.
   */
  public renderFrame(frame: ArenaRenderFrame): void {
    if (!this.isActive() || !this.THREE || !this.renderer || !this.scene || !this.camera) {
      return;
    }

    const THREE = this.THREE;
    const cameraDt = Math.min(0.1, Math.max(0.001, frame.deltaTime || 0.016));
    const visualDt = frame.isPaused || frame.deltaTime <= 0 ? 0 : cameraDt;

    this.syncObstacles(THREE, frame.obstacles);
    this.syncEntities(THREE, frame.entities, visualDt, frame.timeElapsed);
    this.syncTethers(frame.entities);
    this.syncStalkerLocks(frame.entities);
    this.syncProjectiles(frame.projectiles);
    this.syncPulses(frame.pulses);
    this.syncTacticalOverlays(THREE, frame.entities, frame.obstacles, frame.showTacticalOverlays);

    if (visualDt > 0) {
      const shake = this.vfxService.update(
        frame.entities,
        this.entityRigs,
        frame.combatEvents ?? [],
        visualDt,
        frame.timeElapsed
      );
      this.setCameraShakeOffset(shake.offsetX, shake.offsetZ);
    }
    this.updateCamera(frame.cameraMode, cameraDt);

    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Disposes every WebGL geometry, material, texture, rig, and renderer context cleanly.
   * Safe to invoke multiple times or when init() failed/no-oped.
   */
  public dispose(): void {
    this.initToken++;
    this.vfxService.dispose();

    for (const rig of this.entityRigs.values()) {
      rig.dispose();
    }
    this.entityRigs.clear();

    if (this.scene) {
      disposeObject3D(this.scene);
      this.scene.clear();
    }

    if (this.renderer) {
      this.renderer.dispose();
    }

    this.pulsePool = null;
    this.projectileCapsulePool = null;
    this.projectileOctahedronPool = null;
    this.tetherPool = null;
    this.stalkerLockPool = null;
    this.projectileMaterials = null;

    this.THREE = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.obstacleGroup = null;
    this.entityGroup = null;
    this.tetherGroup = null;
    this.projectileGroup = null;
    this.pulseGroup = null;
    this.overlayGroup = null;
    this.vfxGroup = null;
    this.obstacleSignature = '';
    this.cameraShakeX = 0;
    this.cameraShakeZ = 0;
  }

  private setupLighting(THREE: ThreeModule, scene: THREE.Scene): void {
    const light = ARENA_3D_CONFIG.LIGHTING;

    const ambient = new THREE.AmbientLight(light.AMBIENT_HEX, light.AMBIENT_INTENSITY);
    const hemi = new THREE.HemisphereLight(
      light.HEMI_SKY_HEX,
      light.HEMI_GROUND_HEX,
      light.HEMI_INTENSITY
    );

    const key = new THREE.DirectionalLight(light.KEY_HEX, light.KEY_INTENSITY);
    key.position.set(light.KEY_POSITION.x, light.KEY_POSITION.y, light.KEY_POSITION.z);

    const rim = new THREE.DirectionalLight(light.RIM_HEX, light.RIM_INTENSITY);
    rim.position.set(light.RIM_POSITION.x, light.RIM_POSITION.y, light.RIM_POSITION.z);

    scene.add(ambient, hemi, key, rim);
  }

  private setupArenaFloor(THREE: ThreeModule, scene: THREE.Scene): void {
    const size = COMBAT_CONFIG.ARENA_SIZE;
    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    const cfg = ARENA_3D_CONFIG.SCENE;

    // Dark metallic deck plate
    const floorGeo = new THREE.PlaneGeometry(size, size);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: cfg.FLOOR_HEX,
      metalness: 0.65,
      roughness: 0.55
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.5;
    scene.add(floor);

    // Subtle cyberpunk tactical grid
    const grid = new THREE.GridHelper(
      size,
      cfg.FLOOR_GRID_DIVISIONS,
      cfg.FLOOR_GRID_PRIMARY_HEX,
      cfg.FLOOR_GRID_SECONDARY_HEX
    );
    grid.position.y = 0.1;
    scene.add(grid);

    // Glowing arena boundary frame
    const borderPoints = [
      new THREE.Vector3(-half, 1.2, -half),
      new THREE.Vector3(half, 1.2, -half),
      new THREE.Vector3(half, 1.2, half),
      new THREE.Vector3(-half, 1.2, half)
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);
    const borderMat = new THREE.LineBasicMaterial({
      color: cfg.BORDER_GLOW_HEX,
      transparent: true,
      opacity: 0.65
    });
    scene.add(new THREE.LineLoop(borderGeo, borderMat));
  }

  private updateCamera(mode: CameraMode, deltaTime: number): void {
    if (!this.camera) return;

    const cfg = ARENA_3D_CONFIG.CAMERA;
    const targetPos = mode === 'TOP' ? cfg.TOP_POSITION : cfg.ISO_POSITION;
    const targetFrustum = mode === 'TOP' ? cfg.TOP_FRUSTUM_HALF_SIZE : cfg.ISO_FRUSTUM_HALF_SIZE;
    const alpha = 1 - Math.exp(-cfg.TRANSITION_LERP_SPEED * deltaTime);

    this.camera.position.x += (targetPos.x + this.cameraShakeX - this.camera.position.x) * alpha;
    this.camera.position.y += (targetPos.y - this.camera.position.y) * alpha;
    this.camera.position.z += (targetPos.z + this.cameraShakeZ - this.camera.position.z) * alpha;
    if (mode === 'TOP' && Math.abs(this.camera.position.x) < 1.5 && this.cameraShakeX === 0) {
      this.camera.position.x = 0;
    }

    this.currentFrustumHalfSize += (targetFrustum - this.currentFrustumHalfSize) * alpha;
    this.updateCameraFrustum(this.currentFrustumHalfSize);
    this.camera.lookAt(this.cameraShakeX * 0.5, 0, this.cameraShakeZ * 0.5);
  }

  private updateCameraFrustum(frustumHalf: number): void {
    if (!this.camera) return;
    this.camera.left = -frustumHalf * this.aspect;
    this.camera.right = frustumHalf * this.aspect;
    this.camera.top = frustumHalf;
    this.camera.bottom = -frustumHalf;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Rebuilds cover meshes only when the layout signature changes. Each obstacle becomes a compound
   * prop (beveled hull plus emissive trim) whose parts never leave its physics footprint, so the
   * diorama reads as varied cover while staying honest about what blocks movement and LOS.
   */
  private syncObstacles(THREE: ThreeModule, obstacles: AABB[]): void {
    if (!this.obstacleGroup) return;

    const sig = obstacles
      .map((o) => `${o.id}:${o.x},${o.y},${o.width},${o.height},${o.zHeight},${o.propKind ?? ''}`)
      .join('|');
    if (sig === this.obstacleSignature) return;
    this.obstacleSignature = sig;

    this.clearGroup(this.obstacleGroup);
    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    const sceneCfg = ARENA_3D_CONFIG.SCENE;
    const propCfg = ARENA_3D_CONFIG.PROPS;

    for (const obs of obstacles) {
      const paletteKey = obs.propKind ?? 'DEFAULT';
      // Materials are created on first use: a plain obstacle has no ACCENT part, and an
      // unattached material would never be reached by clearGroup's dispose pass.
      let bodyMat: THREE.MeshStandardMaterial | null = null;
      let accentMat: THREE.MeshStandardMaterial | null = null;
      let trimMat: THREE.LineBasicMaterial | null = null;
      const getBodyMat = (): THREE.MeshStandardMaterial =>
        (bodyMat ??= new THREE.MeshStandardMaterial({
          color: propCfg.BODY_HEX[paletteKey],
          metalness: 0.6,
          roughness: 0.45,
          flatShading: true
        }));
      const getAccentMat = (): THREE.MeshStandardMaterial =>
        (accentMat ??= new THREE.MeshStandardMaterial({
          color: propCfg.ACCENT_HEX[paletteKey],
          emissive: propCfg.ACCENT_HEX[paletteKey],
          emissiveIntensity: obs.propKind ? propCfg.ACCENT_EMISSIVE_INTENSITY : 0,
          metalness: 0.4,
          roughness: 0.4,
          flatShading: true
        }));
      const getTrimMat = (): THREE.LineBasicMaterial =>
        (trimMat ??= new THREE.LineBasicMaterial({
          color: sceneCfg.OBSTACLE_TRIM_HEX,
          transparent: true,
          opacity: sceneCfg.OBSTACLE_TRIM_OPACITY
        }));

      for (const propPart of getArenaPropParts(obs)) {
        if (propPart.width <= 0 || propPart.depth <= 0 || propPart.height <= 0) continue;
        const geometry = propPart.beveled
          ? createBeveledBoxGeometry(THREE, propPart.width, propPart.depth, propPart.height, propCfg.BEVEL_SIZE)
          : new THREE.BoxGeometry(propPart.width, propPart.height, propPart.depth).translate(0, propPart.height / 2, 0);
        const mesh = new THREE.Mesh(geometry, propPart.role === 'BODY' ? getBodyMat() : getAccentMat());
        mesh.position.set(
          propPart.x + propPart.width / 2 - half,
          propPart.baseHeight,
          propPart.y + propPart.depth / 2 - half
        );
        this.obstacleGroup.add(mesh);

        // Neon edge trim on hull parts keeps cover silhouettes crisp against the dark floor.
        if (propPart.role === 'BODY') {
          const trim = new THREE.LineSegments(
            new THREE.EdgesGeometry(geometry, propCfg.TRIM_EDGE_THRESHOLD_DEGREES),
            getTrimMat()
          );
          trim.position.copy(mesh.position);
          this.obstacleGroup.add(trim);
        }
      }
    }
  }

  private syncEntities(
    THREE: ThreeModule,
    entities: CombatEntity[],
    deltaTime: number,
    timeElapsed: number
  ): void {
    if (!this.entityGroup) return;

    const liveIds = new Set<string>();
    for (const entity of entities) {
      liveIds.add(entity.id);
      const profile = resolveEntityVisualProfile(entity);
      const expectedKey = getVisualProfileKey(profile);
      let rig = this.entityRigs.get(entity.id);

      if (!rig || rig.profileKey !== expectedKey) {
        if (rig) {
          this.entityGroup.remove(rig.root);
          rig.dispose();
        }
        rig = this.meshFactory.createUnitRig(THREE, profile);
        this.entityRigs.set(entity.id, rig);
        this.entityGroup.add(rig.root);
      }

      this.meshFactory.animateUnitRig(rig, entity, deltaTime, timeElapsed);
    }

    for (const [id, rig] of this.entityRigs.entries()) {
      if (!liveIds.has(id)) {
        this.entityGroup.remove(rig.root);
        rig.dispose();
        this.entityRigs.delete(id);
      }
    }
  }

  /**
   * Builds the pools and the shared geometry and materials they reuse. Called once per renderer init.
   */
  private createEffectPools(THREE: ThreeModule): void {
    if (!this.pulseGroup || !this.projectileGroup || !this.tetherGroup) return;

    const pulseDiscGeometry = new THREE.RingGeometry(0.72, 1, 32);
    pulseDiscGeometry.rotateX(-Math.PI / 2);
    const pulseTorusSource = new THREE.TorusGeometry(
      1,
      1,
      PULSE_TORUS_RADIAL_SEGMENTS,
      PULSE_TORUS_TUBULAR_SEGMENTS
    );
    pulseTorusSource.rotateX(Math.PI / 2);

    this.pulsePool = new ArenaObjectPool(this.pulseGroup, () => {
      const root = new THREE.Group();
      const torus = new THREE.Mesh(
        pulseTorusSource.clone(),
        new THREE.MeshBasicMaterial({
          color: ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS.EMP,
          transparent: true,
          depthWrite: false
        })
      );
      // WHY: the torus is rewritten in place every frame, so its cached bounding sphere would go stale.
      torus.frustumCulled = false;
      const disc = new THREE.Mesh(
        pulseDiscGeometry,
        new THREE.MeshBasicMaterial({
          color: ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS.EMP,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      root.add(torus, disc);
      return root;
    });
    pulseTorusSource.dispose();

    const palette = ARENA_3D_CONFIG.PALETTE;
    this.projectileMaterials = {
      ENERGY: new THREE.MeshBasicMaterial({ color: palette.PROJECTILE_ENERGY_HEX }),
      SLASHING: new THREE.MeshBasicMaterial({ color: palette.PROJECTILE_SLASHING_HEX }),
      KINETIC: new THREE.MeshBasicMaterial({ color: palette.PROJECTILE_KINETIC_HEX })
    };
    const capsuleGeometry = new THREE.CapsuleGeometry(2.2, 11, 4, 6);
    capsuleGeometry.rotateZ(Math.PI / 2);
    const octahedronGeometry = new THREE.OctahedronGeometry(1, 0);
    this.projectileCapsulePool = new ArenaObjectPool(
      this.projectileGroup,
      () => new THREE.Mesh(capsuleGeometry, this.projectileMaterials?.ENERGY)
    );
    this.projectileOctahedronPool = new ArenaObjectPool(
      this.projectileGroup,
      () => new THREE.Mesh(octahedronGeometry, this.projectileMaterials?.KINETIC)
    );

    const tetherMaterial = new THREE.LineBasicMaterial({
      color: ARENA_3D_CONFIG.PALETTE.TETHER_HEX,
      transparent: true,
      opacity: 0.65
    });
    const stalkerLockMaterial = new THREE.LineBasicMaterial({
      color: ARENA_3D_CONFIG.PALETTE.STALKER_LOCK_HEX,
      transparent: true,
      opacity: 0.85
    });
    this.stalkerLockPool = new ArenaObjectPool(this.tetherGroup, () => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(geometry, stalkerLockMaterial);
      // WHY: both points are rewritten every frame, so a cached bounding sphere would go stale.
      line.frustumCulled = false;
      return line;
    });
    this.tetherScratch = new Float32Array((TETHER_CURVE_DIVISIONS + 1) * 3);
    this.tetherPool = new ArenaObjectPool(this.tetherGroup, () => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array((TETHER_CURVE_DIVISIONS + 1) * 3), 3)
      );
      const line = new THREE.Line(geometry, tetherMaterial);
      // WHY: the points are rewritten every frame, so a cached bounding sphere would go stale.
      line.frustumCulled = false;
      return line;
    });
  }

  private syncTethers(entities: CombatEntity[]): void {
    const pool = this.tetherPool;
    if (!pool) return;
    pool.beginFrame();

    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    for (const { slave, master } of getActiveTetherPairs(entities)) {
      const startX = slave.position.x - half;
      const startY = Math.max(8, slave.z);
      const startZ = slave.position.y - half;
      const endX = master.position.x - half;
      const endY = Math.max(8, master.z);
      const endZ = master.position.y - half;
      // Control point: curve midpoint raised by 10 units, as before pooling.
      const line = pool.acquire();
      const scratch = this.tetherScratch;
      writeQuadraticBezierPoints(
        scratch,
        startX,
        startY,
        startZ,
        (startX + endX) / 2,
        (startY + endY) / 2 + 10,
        (startZ + endZ) / 2,
        endX,
        endY,
        endZ
      );
      const positions = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      (positions.array as Float32Array).set(scratch);
      positions.needsUpdate = true;
    }
    pool.endFrame();
  }

  /**
   * Draws one line from each living Stalker to the drone it has locked (core_mechanics 6.10.1b).
   * WHY always on: the passive player learns who is hunted only from this line, so it must not hide
   * behind the tactical-overlay toggle.
   */
  private syncStalkerLocks(entities: CombatEntity[]): void {
    const pool = this.stalkerLockPool;
    if (!pool) return;
    pool.beginFrame();
    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    for (const stalker of entities) {
      if (stalker.archetype !== 'STALKER' || stalker.stats.hp <= 0 || !stalker.stalkerLockTargetId) continue;
      const target = entities.find((candidate) => candidate.id === stalker.stalkerLockTargetId);
      if (!target || target.stats.hp <= 0 || target.state === 'WITHDRAWN') continue;
      const line = pool.acquire();
      const positions = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      (positions.array as Float32Array).set([
        stalker.position.x - half,
        Math.max(10, stalker.z),
        stalker.position.y - half,
        target.position.x - half,
        Math.max(10, target.z),
        target.position.y - half
      ]);
      positions.needsUpdate = true;
    }
    pool.endFrame();
  }

  private syncProjectiles(projectiles: Projectile[]): void {
    const capsulePool = this.projectileCapsulePool;
    const octahedronPool = this.projectileOctahedronPool;
    const materials = this.projectileMaterials;
    if (!capsulePool || !octahedronPool || !materials) return;
    capsulePool.beginFrame();
    octahedronPool.beginFrame();

    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    for (const proj of projectiles) {
      const isEnergy = proj.damageType === 'ENERGY';
      const mesh = isEnergy ? capsulePool.acquire() : octahedronPool.acquire();
      mesh.material =
        proj.damageType === 'ENERGY'
          ? materials.ENERGY
          : proj.damageType === 'SLASHING'
            ? materials.SLASHING
            : materials.KINETIC;
      if (isEnergy) {
        mesh.scale.set(1, 1, 1);
      } else {
        mesh.scale.setScalar(Math.max(3, proj.radius));
      }
      mesh.position.set(proj.position.x - half, 18, proj.position.y - half);
      mesh.rotation.y = -Math.atan2(proj.velocity.y, proj.velocity.x);
    }
    capsulePool.endFrame();
    octahedronPool.endFrame();
  }

  private syncPulses(pulses: PulseEffect[]): void {
    const pool = this.pulsePool;
    if (!pool) return;
    pool.beginFrame();

    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    for (const pulse of pulses) {
      const progress = Math.min(1, pulse.timer / Math.max(0.01, pulse.duration));
      const alpha = Math.max(0, 1 - progress);
      const radius = Math.max(4, pulse.radius);

      const root = pool.acquire();
      const torus = root.children[0] as THREE.Mesh;
      const disc = root.children[1] as THREE.Mesh;

      updatePulseTorusPositions(torus.geometry, radius, Math.max(1.5, 4.5 * alpha));
      (torus.material as THREE.MeshBasicMaterial).opacity = alpha * 0.9;
      torus.position.set(pulse.x - half, 14, pulse.y - half);

      disc.scale.set(radius, 1, radius);
      (disc.material as THREE.MeshBasicMaterial).opacity = alpha * 0.18;
      disc.position.set(pulse.x - half, 2, pulse.y - half);
    }
    pool.endFrame();
  }

  private syncTacticalOverlays(
    THREE: ThreeModule,
    entities: CombatEntity[],
    obstacles: AABB[],
    enabled: boolean
  ): void {
    if (!this.overlayGroup) return;
    this.clearGroup(this.overlayGroup);
    if (!enabled) return;

    const half = ARENA_3D_CONFIG.WORLD_HALF_SIZE;

    for (const entity of entities) {
      if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') continue;
      const wx = entity.position.x - half;
      const wz = entity.position.y - half;
      const radarRadius = entity.stats.sensorRange || COMBAT_CONFIG.RANGES.RADAR_RANGE;

      if (entity.type === 'ENEMY') {
        // Obstacle-clipped 120-degree enemy FOV fan mesh on floor
        const halfFov = (120 * Math.PI) / 360;
        const segments = 24;
        const positions: number[] = [];

        for (let i = 0; i < segments; i++) {
          const a1 = entity.rotation - halfFov + (2 * halfFov * i) / segments;
          const a2 = entity.rotation - halfFov + (2 * halfFov * (i + 1)) / segments;
          const d1 = this.castOverlayRay(entity, a1, radarRadius, obstacles);
          const d2 = this.castOverlayRay(entity, a2, radarRadius, obstacles);

          positions.push(
            wx,
            1.2,
            wz,
            wx + Math.cos(a1) * d1,
            1.2,
            wz + Math.sin(a1) * d1,
            wx + Math.cos(a2) * d2,
            1.2,
            wz + Math.sin(a2) * d2
          );
        }

        const fanGeo = new THREE.BufferGeometry();
        fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const fanMat = new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        this.overlayGroup.add(new THREE.Mesh(fanGeo, fanMat));
      } else {
        const ringGeo = new THREE.RingGeometry(radarRadius - 1.5, radarRadius, 48);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(wx, 1.0, wz);
        this.overlayGroup.add(ring);
      }

      // LOS target lock beam
      if (entity.targetId) {
        const target = entities.find((candidate) => candidate.id === entity.targetId);
        if (target && target.stats.hp > 0 && target.state !== 'WITHDRAWN') {
          const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(wx, Math.max(10, entity.z), wz),
            new THREE.Vector3(
              target.position.x - half,
              Math.max(10, target.z),
              target.position.y - half
            )
          ]);
          const lineMat = new THREE.LineBasicMaterial({
            color: entity.type === 'PLAYER' ? 0x22d3ee : 0xef4444,
            transparent: true,
            opacity: 0.35
          });
          this.overlayGroup.add(new THREE.Line(lineGeo, lineMat));
        }
      }

      // Last-seen search crosshair
      if (entity.state === 'SEARCHING' && entity.lastSeenPos) {
        const lx = entity.lastSeenPos.x - half;
        const lz = entity.lastSeenPos.y - half;
        const crossGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(lx - 8, 2, lz),
          new THREE.Vector3(lx + 8, 2, lz),
          new THREE.Vector3(lx, 2, lz - 8),
          new THREE.Vector3(lx, 2, lz + 8)
        ]);
        const crossMat = new THREE.LineBasicMaterial({ color: 0xeab308 });
        this.overlayGroup.add(new THREE.LineSegments(crossGeo, crossMat));
      }
    }
  }

  private castOverlayRay(
    entity: CombatEntity,
    angle: number,
    maxDistance: number,
    obstacles: AABB[]
  ): number {
    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    let dist = maxDistance;
    for (const obs of obstacles) {
      if (entity.z >= (obs.zHeight ?? 0)) continue;
      const hit = VectorMath.intersectRayAABB(entity.position, dir, maxDistance, obs);
      if (hit && hit.distance < dist) {
        dist = hit.distance;
      }
    }
    return dist;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject3D(child);
    }
  }
}
