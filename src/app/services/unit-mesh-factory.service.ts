import { Injectable } from '@angular/core';
import type * as THREE from 'three';
import { ARENA_3D_CONFIG, PART_VISUALS } from '../constants/arena-3d-config';
import { CombatEntity } from '../models/combat-model';
import { FormShape, UnitVisualProfile, UnitVisualRig } from '../models/visual-rig-model';
import { SHARED_RESOURCE_FLAG, ThreeModule, disposeObject3D } from '../utils/three-loader.utils';

/**
 * Deterministic phase seed derived from entity ID so hovering units bob out of sync.
 */
function hashEntityPhase(entityId: string): number {
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 360) * (Math.PI / 180);
}

/**
 * Computes a stable cache key for a UnitVisualProfile so rigs rebuild only when
 * visible hardware, role, or archetype actually changes.
 */
export function getVisualProfileKey(profile: UnitVisualProfile): string {
  return [
    profile.entityType,
    profile.formShape ?? 'none',
    profile.hullFinish ?? PART_VISUALS.DEFAULT_HULL_FINISH,
    profile.damageType,
    profile.bladeGlow === false ? 'dim' : 'glow',
    profile.exhaust ?? PART_VISUALS.DEFAULT_EXHAUST,
    profile.squadRole ?? 'SOLO',
    profile.archetype ?? 'none',
    profile.hasShieldCap ? 'sh' : 'no',
    profile.radius
  ].join('|');
}

/**
 * Derives a fallback UnitVisualProfile for any CombatEntity missing explicit visual metadata
 * (for example synthetic entities in unit tests).
 */
export function resolveEntityVisualProfile(entity: CombatEntity): UnitVisualProfile {
  if (entity.visual) {
    return {
      ...entity.visual,
      squadRole: entity.squadRole ?? entity.visual.squadRole
    };
  }
  return {
    entityType: entity.type,
    formShape: entity.type === 'PLAYER' ? 'shuriken' : undefined,
    hullFinish: entity.stats.armorType === 'HEAVY_ARMOR' ? 'durasteel' : PART_VISUALS.DEFAULT_HULL_FINISH,
    damageType: entity.stats.damageType,
    squadRole: entity.squadRole ?? 'SOLO',
    archetype: entity.archetype,
    hasShieldCap: entity.stats.maxShields > 0,
    radius: entity.radius,
    baseColor: entity.color
  };
}

/**
 * Material slots shared by every player chassis form. A future glTF chassis names its
 * materials after these slots (docs/game_design.md §9.1 asset contract).
 */
interface ChassisMaterials {
  face: THREE.MeshStandardMaterial;
  edge: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
  grip: THREE.MeshStandardMaterial;
}

/** Dagger fuller thickness as a fraction of the visual radius. */
const FULLER_THICKNESS_RATIO = 0.17;
/** Uniform scale that fits the authored dagger span inside the shield dome. */
const DAGGER_FIT_SCALE = 0.77;

const STUDIO_ENV_WIDTH = 64;
const STUDIO_ENV_HEIGHT = 32;
let cachedStudioEnvironmentMap: THREE.DataTexture | null = null;
let studioEnvironmentMapUserCount = 0;

/**
 * Acquires the shared procedural "studio" reflection map: a dark room with two bright
 * softbox bands. Why: without any environment, MeshStandardMaterial metal reflects
 * nothing and reads as flat plastic. An equirect DataTexture needs no renderer and no
 * extra import; three.js converts it to PMREM on first use per renderer.
 * Each call must be paired with releaseStudioEnvironmentMap (done by rig.dispose).
 */
function acquireStudioEnvironmentMap(THREE: ThreeModule): THREE.DataTexture {
  studioEnvironmentMapUserCount++;
  if (cachedStudioEnvironmentMap) {
    return cachedStudioEnvironmentMap;
  }
  const pixels = new Uint8Array(STUDIO_ENV_WIDTH * STUDIO_ENV_HEIGHT * 4);
  for (let row = 0; row < STUDIO_ENV_HEIGHT; row++) {
    // row 0 is the bottom of the equirect (floor), last row is the sky
    const elevation = row / (STUDIO_ENV_HEIGHT - 1);
    for (let column = 0; column < STUDIO_ENV_WIDTH; column++) {
      const azimuth = column / STUDIO_ENV_WIDTH;
      let brightness = 18 + elevation * 50;
      const isKeySoftbox = elevation > 0.62 && elevation < 0.8 && azimuth > 0.1 && azimuth < 0.35;
      const isRimSoftbox = elevation > 0.5 && elevation < 0.62 && azimuth > 0.6 && azimuth < 0.72;
      if (isKeySoftbox) brightness = 255;
      if (isRimSoftbox) brightness = 170;
      const offset = (row * STUDIO_ENV_WIDTH + column) * 4;
      pixels[offset] = brightness;
      pixels[offset + 1] = brightness;
      pixels[offset + 2] = Math.min(255, brightness + 12);
      pixels[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, STUDIO_ENV_WIDTH, STUDIO_ENV_HEIGHT, THREE.RGBAFormat);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.userData[SHARED_RESOURCE_FLAG] = true;
  texture.needsUpdate = true;
  cachedStudioEnvironmentMap = texture;
  return texture;
}

/**
 * Releases one user of the shared reflection map and disposes it when the last rig is gone.
 * Why: each WebGLRenderer that rendered the map registers a 'dispose' listener on it for its
 * PMREM copy. Disposing the texture fires those listeners, which detach themselves and free
 * the PMREM targets; a map that is never disposed would keep every past renderer and canvas
 * reachable after route changes. The flagged texture is skipped by disposeObject3D, so only
 * this counter frees it.
 */
function releaseStudioEnvironmentMap(): void {
  studioEnvironmentMapUserCount = Math.max(0, studioEnvironmentMapUserCount - 1);
  if (studioEnvironmentMapUserCount === 0 && cachedStudioEnvironmentMap) {
    cachedStudioEnvironmentMap.dispose();
    cachedStudioEnvironmentMap = null;
  }
}

interface RigFpvMotionState {
  prevVx: number;
  prevVy: number;
  prevTimeElapsed: number;
  pitchRad: number;
  bankRad: number;
  initialized: boolean;
}

/**
 * Factory and animator for procedural beveled-metal UnitVisualRigs.
 * Shared by ThreeArenaRendererService and DroneTurntableComponent so Workshop previews
 * match live combat rigs 1:1 while allowing future .glb asset swaps without animation rewrites.
 */
@Injectable({ providedIn: 'root' })
export class UnitMeshFactoryService {
  private readonly fpvMotionState = new WeakMap<UnitVisualRig, RigFpvMotionState>();

  /**
   * Builds a complete hybrid UnitVisualRig with standardized animation and VFX anchors.
   */
  public createUnitRig(THREE: ThreeModule, profile: UnitVisualProfile): UnitVisualRig {
    const root = new THREE.Group();
    const spinGroup = new THREE.Group();
    // Apply world-space pitch/bank (X, Z) outside local rotor spin (Y) so FPV leaning never wobbles
    spinGroup.rotation.order = 'XZY';
    root.add(spinGroup);

    const visualRadius = Math.max(8, profile.radius) * ARENA_3D_CONFIG.ANIMATION.RIG_VISUAL_SCALE;
    const scaledProfile = { ...profile, radius: visualRadius };

    const { coreMesh, baseEmissiveHex, baseEmissiveIntensity } =
      profile.entityType === 'PLAYER'
        ? this.buildPlayerChassis(THREE, spinGroup, scaledProfile)
        : this.buildEnemyChassis(THREE, spinGroup, scaledProfile);

    const radius = visualRadius;
    const floorClearance = this.measureFloorClearance(THREE, spinGroup);

    // Translucent faceted energy shield dome
    const shieldGeo = new THREE.IcosahedronGeometry(radius * 1.48, 1);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
      emissive: ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.24,
      wireframe: false,
      flatShading: true,
      depthWrite: false
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.visible = profile.hasShieldCap;
    root.add(shieldMesh);

    // Shield Flare immunity ring
    const immunityGeo = new THREE.TorusGeometry(radius * 1.65, 1.6, 6, 20);
    immunityGeo.rotateX(Math.PI / 2);
    const immunityMat = new THREE.MeshBasicMaterial({
      color: ARENA_3D_CONFIG.PALETTE.IMMUNITY_HEX,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    const immunityRingMesh = new THREE.Mesh(immunityGeo, immunityMat);
    immunityRingMesh.visible = false;
    root.add(immunityRingMesh);

    // Role identification cue (MASTER crown ring + diamond, SLAVE orbital ring)
    const roleRingMesh = this.buildRoleRing(THREE, profile, radius);
    if (roleRingMesh) {
      root.add(roleRingMesh);
    }

    // Magenta Chaos jitter ring (PLAYER only)
    let chaosRingMesh: THREE.Mesh | null = null;
    if (profile.entityType === 'PLAYER') {
      const chaosGeo = new THREE.TorusGeometry(radius * 1.56, 1.5, 5, 8);
      chaosGeo.rotateX(Math.PI / 2);
      const chaosMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.CHAOS_HEX,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      });
      chaosRingMesh = new THREE.Mesh(chaosGeo, chaosMat);
      chaosRingMesh.visible = false;
      root.add(chaosRingMesh);
    }

    // Grounded soft shadow disc kept at floor height during animation
    const shadowGeo = new THREE.CircleGeometry(radius * 1.05, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = -20;
    root.add(shadowMesh);

    // Standardized anchor for ribbon trails and thruster VFX
    const trailAnchor = new THREE.Object3D();
    trailAnchor.position.set(0, 0, 0);
    root.add(trailAnchor);

    const profileKey = getVisualProfileKey(profile);
    let isDisposed = false;

    return {
      root,
      spinGroup,
      coreMesh,
      shieldMesh,
      immunityRingMesh,
      trailAnchor,
      roleRingMesh,
      chaosRingMesh,
      shadowMesh,
      baseEmissiveHex,
      baseEmissiveIntensity,
      profileKey,
      floorClearance,
      dispose: () => {
        if (isDisposed) return;
        isDisposed = true;
        disposeObject3D(root);
        if (profile.entityType === 'PLAYER') {
          releaseStudioEnvironmentMap();
        }
      }
    };
  }

  /**
   * Updates a live arena UnitVisualRig's world transform, spin, velocity pitch/bank lean,
   * hover bobbing, hit-flash spike, power-down droop, and status rings from CombatEntity state.
   */
  public animateUnitRig(
    rig: UnitVisualRig,
    entity: CombatEntity,
    deltaTime: number,
    timeElapsed: number
  ): void {
    const anim = ARENA_3D_CONFIG.ANIMATION;
    const halfSize = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    const isDestroyed = entity.stats.hp <= 0;
    const isWithdrawn = entity.state === 'WITHDRAWN';
    const isPoweredDown = entity.state === 'REBOOTING' || entity.state === 'STUNNED';

    const worldX = entity.position.x - halfSize;
    const worldZ = entity.position.y - halfSize;

    const baseElevation =
      entity.z > 0
        ? entity.z
        : entity.type === 'ENEMY'
          ? anim.ENEMY_DEFAULT_ELEVATION
          : 25;

    const phase = hashEntityPhase(entity.id);
    const bobOffset =
      isDestroyed || isPoweredDown
        ? 0
        : Math.sin(timeElapsed * anim.HOVER_BOB_FREQUENCY + phase) * anim.HOVER_BOB_AMPLITUDE;

    let worldY = baseElevation + bobOffset;
    if (isDestroyed) {
      worldY = Math.max(anim.WRECK_ELEVATION, rig.floorClearance.wreck);
    } else if (isPoweredDown) {
      worldY = Math.max(4, baseElevation - anim.POWER_DOWN_DROOP_Y, rig.floorClearance.poweredDown);
    }

    rig.root.position.set(worldX, worldY, worldZ);
    rig.shadowMesh.position.y = -worldY + 0.6;
    rig.shadowMesh.visible = !isWithdrawn;

    // Speed-scaled spin vs facing alignment
    const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
    const formShape = entity.visual?.formShape;

    if (isDestroyed) {
      this.fpvMotionState.delete(rig);
      rig.spinGroup.rotation.x = anim.WRECK_PITCH_RAD;
      rig.spinGroup.rotation.z = anim.WRECK_ROLL_RAD;
    } else if (isPoweredDown) {
      this.fpvMotionState.delete(rig);
      rig.spinGroup.rotation.x = anim.POWER_DOWN_PITCH_RAD;
      rig.spinGroup.rotation.z = Math.sin(timeElapsed * 18) * (entity.state === 'STUNNED' ? anim.STUN_ROLL_JITTER_RAD : 0.03);
    } else if (deltaTime > 0) {
      // Aggressive FPV dive-pitch into travel vector + lateral turn-banking roll (core_mechanics.md Sec 8.2)
      const isPlayer = entity.type === 'PLAYER';
      const isBoostedStrike =
        isPlayer &&
        (entity.state === 'STRIKING' ||
          (entity.activeGambit != null && entity.activeGambit.remainingDuration > 0));
      const maxPitch = isPlayer ? anim.MAX_VELOCITY_TILT_RAD : anim.ENEMY_MAX_TILT_RAD;
      const pitchBoost = isBoostedStrike ? anim.STRIKE_DIVE_PITCH_BOOST : 1.0;
      const targetPitch = Math.min(
        maxPitch,
        Math.min(1, speed / anim.VELOCITY_TILT_SPEED_REF) * maxPitch * pitchBoost
      );

      let motion = this.fpvMotionState.get(rig);
      if (!motion) {
        motion = {
          prevVx: entity.velocity.x,
          prevVy: entity.velocity.y,
          prevTimeElapsed: timeElapsed,
          pitchRad: targetPitch,
          bankRad: 0,
          initialized: false
        };
        this.fpvMotionState.set(rig, motion);
      }

      const safeDt = Math.max(0.001, Math.min(0.1, deltaTime));
      const fx = speed > 1 ? entity.velocity.x / speed : 0;
      const fz = speed > 1 ? entity.velocity.y / speed : 0;

      let targetBank = 0;
      if (motion.initialized && timeElapsed < motion.prevTimeElapsed) {
        // Encounter clock reset: clear previous velocity history so spawn does not spike bank
        motion.prevVx = entity.velocity.x;
        motion.prevVy = entity.velocity.y;
        motion.prevTimeElapsed = timeElapsed;
      } else if (motion.initialized && isPlayer && speed > 1) {
        const simDt = timeElapsed - motion.prevTimeElapsed;
        if (simDt > 1e-6) {
          // Finite-difference over elapsed simulation time so 1X and 2X speeds bank identically
          const clampedSimDt = Math.max(0.001, Math.min(0.2, simDt));
          const accelX = (entity.velocity.x - motion.prevVx) / clampedSimDt;
          const accelZ = (entity.velocity.y - motion.prevVy) / clampedSimDt;
          // Right vector on XZ plane (f x up) = (-fz, fx); positive lateral accel banks right wing down
          const lateralAccel = accelX * -fz + accelZ * fx;
          targetBank = Math.max(
            -anim.MAX_TURN_BANK_RAD,
            Math.min(
              anim.MAX_TURN_BANK_RAD,
              (lateralAccel / anim.TURN_BANK_ACCEL_REF) * anim.MAX_TURN_BANK_RAD
            )
          );
        } else {
          // Simulation clock held steady (e.g. hit-stop): preserve current bank angle
          targetBank = motion.bankRad;
        }
      }

      if (!motion.initialized) {
        motion.pitchRad = targetPitch;
        motion.bankRad = targetBank;
        motion.initialized = true;
      } else {
        const blendAlpha = 1 - Math.exp(-anim.FPV_TILT_LERP_SPEED * safeDt);
        motion.pitchRad += (targetPitch - motion.pitchRad) * blendAlpha;
        motion.bankRad += (targetBank - motion.bankRad) * blendAlpha;
      }

      motion.prevVx = entity.velocity.x;
      motion.prevVy = entity.velocity.y;
      motion.prevTimeElapsed = timeElapsed;

      rig.spinGroup.rotation.x = fz * motion.pitchRad + fx * motion.bankRad;
      rig.spinGroup.rotation.z = -fx * motion.pitchRad + fz * motion.bankRad;

      if (isPlayer && formShape !== 'dagger') {
        const spinRate = anim.PLAYER_BASE_SPIN_RAD_PER_SEC + speed * anim.PLAYER_SPEED_SPIN_FACTOR;
        rig.spinGroup.rotation.y += spinRate * safeDt;
      } else {
        // Align nose along entity.rotation (simulation +X = 0 rad, +Y = +PI/2 rad -> Three -rotation)
        rig.spinGroup.rotation.y = -entity.rotation;
      }
    }

    // Shield dome visibility & breathing pulse
    const hasShields = !isDestroyed && !isWithdrawn && entity.stats.shields > 0;
    rig.shieldMesh.visible = hasShields;
    if (hasShields) {
      const pulse = 1 + Math.sin(timeElapsed * anim.SHIELD_PULSE_SPEED + phase) * 0.04;
      rig.shieldMesh.scale.setScalar(pulse);
    }

    // Shield Flare immunity ring
    const hasImmunity = !isDestroyed && !isWithdrawn && (entity.damageImmunityTimer ?? 0) > 0;
    rig.immunityRingMesh.visible = hasImmunity;
    if (hasImmunity) {
      rig.immunityRingMesh.rotation.z = timeElapsed * 5.0;
    }

    // Role ring (hidden on destroyed/withdrawn)
    if (rig.roleRingMesh) {
      rig.roleRingMesh.visible = !isDestroyed && !isWithdrawn;
      if (rig.roleRingMesh.visible) {
        rig.roleRingMesh.rotation.y = timeElapsed * 1.4;
      }
    }

    // Magenta Chaos jitter ring (suppressed on WITHDRAWN or destroyed)
    if (rig.chaosRingMesh) {
      const inChaos = !isDestroyed && !isWithdrawn && (entity.chaosTimer ?? 0) > 0;
      const flickerOn = Math.floor(timeElapsed * anim.CHAOS_FLICKER_HZ) % 2 === 0;
      rig.chaosRingMesh.visible = inChaos && flickerOn;
      if (rig.chaosRingMesh.visible) {
        rig.chaosRingMesh.rotation.y = -timeElapsed * 9;
      }
    }

    // Core emissive state (hit flash, power-down, wreck)
    const coreMat = rig.coreMesh.material as THREE.MeshStandardMaterial;
    if (coreMat && 'emissive' in coreMat) {
      if (entity.hitFlash > 0 && !isDestroyed) {
        coreMat.emissive.setHex(anim.HIT_FLASH_EMISSIVE_HEX);
        coreMat.emissiveIntensity = anim.HIT_FLASH_EMISSIVE_INTENSITY;
      } else if (isDestroyed) {
        coreMat.emissive.setHex(ARENA_3D_CONFIG.PALETTE.WRECK_HEX);
        coreMat.emissiveIntensity = 0.08;
      } else if (isPoweredDown) {
        coreMat.emissive.setHex(rig.baseEmissiveHex);
        coreMat.emissiveIntensity = 0.12;
      } else {
        coreMat.emissive.setHex(rig.baseEmissiveHex);
        coreMat.emissiveIntensity = rig.baseEmissiveIntensity;
      }
    }

    // Ghosted WITHDRAWN transparency across chassis meshes
    this.applyChassisOpacity(rig.spinGroup, isWithdrawn ? anim.WITHDRAWN_OPACITY : 1.0);
  }

  /**
   * Measures how high the root must sit so the tilted chassis never sinks below the arena floor.
   * Why: wreck and power-down poses tilt the chassis while the root drops low; a tall form
   * (Sphere) or a wide form tilted on edge would otherwise clip through the floor. Measured
   * from the built meshes, so it also holds for future glTF chassis.
   */
  private measureFloorClearance(
    THREE: ThreeModule,
    spinGroup: THREE.Group
  ): { wreck: number; poweredDown: number } {
    const anim = ARENA_3D_CONFIG.ANIMATION;
    const clearanceFor = (pitchRad: number, rollRad: number): number => {
      spinGroup.rotation.set(pitchRad, 0, rollRad);
      spinGroup.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(spinGroup, true);
      return Math.max(0, -bounds.min.y) + anim.FLOOR_CLEARANCE_MARGIN;
    };
    const wreck = clearanceFor(anim.WRECK_PITCH_RAD, anim.WRECK_ROLL_RAD);
    const poweredDown = clearanceFor(anim.POWER_DOWN_PITCH_RAD, anim.STUN_ROLL_JITTER_RAD);
    spinGroup.rotation.set(0, 0, 0);
    spinGroup.updateMatrixWorld(true);
    return { wreck, poweredDown };
  }

  /**
   * Builds the player chassis for the equipped Form Design.
   * Why: each form must read by silhouette at ~30 px on a phone, so every form is a flat,
   * beveled outline (docs/game_design.md §9.1). Hull tier sets the edge metal finish and
   * the Blade damage type sets the glow accent; the core mesh carries the squad-role color
   * and the hit-flash state driven by animateUnitRig.
   */
  private buildPlayerChassis(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    profile: UnitVisualProfile
  ): { coreMesh: THREE.Mesh; baseEmissiveHex: number; baseEmissiveIntensity: number } {
    const radius = Math.max(8, profile.radius);
    const roleHex =
      ARENA_3D_CONFIG.PALETTE.ROLES[profile.squadRole ?? 'SOLO'] ??
      ARENA_3D_CONFIG.PALETTE.ROLES.SOLO;
    const materials = this.createChassisMaterials(THREE, profile);
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: roleHex,
      emissive: roleHex,
      emissiveIntensity: 0.92,
      metalness: 0.25,
      roughness: 0.22
    });

    const shape = profile.formShape ?? 'shuriken';
    const builders: Record<FormShape, () => THREE.Mesh> = {
      shuriken: () => this.buildShurikenForm(THREE, spinGroup, radius, materials, coreMaterial),
      disc: () => this.buildDiscForm(THREE, spinGroup, radius, materials, coreMaterial),
      dagger: () => this.buildDaggerForm(THREE, spinGroup, radius, materials, coreMaterial),
      sphere: () => this.buildSphereForm(THREE, spinGroup, radius, materials, coreMaterial),
      'ion-edge': () => this.buildIonEdgeForm(THREE, spinGroup, radius, materials, coreMaterial)
    };
    const coreMesh = (builders[shape] ?? builders.shuriken)();

    return { coreMesh, baseEmissiveHex: roleHex, baseEmissiveIntensity: 0.9 };
  }

  /**
   * Creates the four chassis material slots shared by every player form.
   * Why: one slot contract (face, edge, glow, grip) keeps procedural forms and future glTF
   * assets interchangeable, since a .glb only has to name its materials the same way.
   */
  private createChassisMaterials(THREE: ThreeModule, profile: UnitVisualProfile): ChassisMaterials {
    const chassis = ARENA_3D_CONFIG.PALETTE.CHASSIS;
    const hullFinish =
      ARENA_3D_CONFIG.PALETTE.HULL_FINISHES[profile.hullFinish ?? PART_VISUALS.DEFAULT_HULL_FINISH] ??
      ARENA_3D_CONFIG.PALETTE.HULL_FINISHES[PART_VISUALS.DEFAULT_HULL_FINISH];
    const accentHex =
      ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS[profile.damageType] ??
      ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS.SLASHING;
    const environmentMap = acquireStudioEnvironmentMap(THREE);

    // Slots are created on first use: a form that never touches one (for example the Shuriken has no
    // grip) would otherwise leave an unattached material that disposeObject3D can never reach.
    const lazySlot = <T extends THREE.Material>(create: () => T): (() => T) => {
      let created: T | null = null;
      return () => (created ??= create());
    };
    const getFace = lazySlot(
      () =>
        new THREE.MeshStandardMaterial({
          color: chassis.FACE_HEX,
          metalness: chassis.FACE_METALNESS,
          roughness: chassis.FACE_ROUGHNESS,
          envMap: environmentMap,
          envMapIntensity: chassis.ENV_MAP_INTENSITY
        })
    );
    const getEdge = lazySlot(
      () =>
        new THREE.MeshStandardMaterial({
          color: hullFinish.hex,
          metalness: hullFinish.metalness,
          roughness: hullFinish.roughness,
          envMap: environmentMap,
          envMapIntensity: chassis.ENV_MAP_INTENSITY
        })
    );
    const getGlow = lazySlot(
      () =>
        new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity:
            profile.bladeGlow === false ? chassis.DIM_GLOW_EMISSIVE_INTENSITY : chassis.GLOW_EMISSIVE_INTENSITY,
          roughness: 0.3
        })
    );
    const getGrip = lazySlot(
      () =>
        new THREE.MeshStandardMaterial({
          color: chassis.GRIP_HEX,
          metalness: 0.3,
          roughness: 0.85
        })
    );

    return {
      get face() {
        return getFace();
      },
      get edge() {
        return getEdge();
      },
      get glow() {
        return getGlow();
      },
      get grip() {
        return getGrip();
      }
    };
  }

  /**
   * Extrudes a flat 2D outline into a beveled plate lying in the XZ plane, centered on Y = 0.
   * Why: ExtrudeGeometry emits caps as group 0 and sides plus bevel as group 1, so the
   * face/edge material pair gives dark plates with bright machined edges in one mesh.
   */
  private extrudePlate(
    THREE: ThreeModule,
    outline: THREE.Shape,
    thickness: number,
    bevel: number,
    materials: ChassisMaterials,
    curveSegments = 10
  ): THREE.Mesh {
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 1.2,
      bevelSegments: 1,
      curveSegments
    });
    geometry.translate(0, 0, -thickness / 2);
    geometry.rotateX(-Math.PI / 2);
    return new THREE.Mesh(geometry, [materials.face, materials.edge]);
  }

  /**
   * Shuriken: flat 4-point star with concave swept edges, a hub ring and a glowing core
   * seated in the center hole (mockup: docs/references/mockup-hardware-workshop.jpg).
   */
  private buildShurikenForm(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    radius: number,
    materials: ChassisMaterials,
    coreMaterial: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    const pointCount = 4;
    const tipRadius = radius * 1.15;
    const waistRadius = radius * 0.22;
    // Offsetting the curve control point backwards hooks each leading edge into a swept blade
    const sweepOffsetRad = 0.35;
    const star = new THREE.Shape();
    for (let pointIndex = 0; pointIndex < pointCount; pointIndex++) {
      const tipAngle = (pointIndex / pointCount) * Math.PI * 2;
      const nextTipAngle = ((pointIndex + 1) / pointCount) * Math.PI * 2;
      const waistAngle = (tipAngle + nextTipAngle) / 2 - sweepOffsetRad;
      if (pointIndex === 0) {
        star.moveTo(Math.cos(tipAngle) * tipRadius, Math.sin(tipAngle) * tipRadius);
      }
      star.quadraticCurveTo(
        Math.cos(waistAngle) * waistRadius,
        Math.sin(waistAngle) * waistRadius,
        Math.cos(nextTipAngle) * tipRadius,
        Math.sin(nextTipAngle) * tipRadius
      );
    }
    const hubHole = new THREE.Path();
    // Inner bevel grows into the hole by 1.2 x bevel (0.096r), so 0.3r leaves room for the 0.19r core
    hubHole.absarc(0, 0, radius * 0.3, 0, Math.PI * 2, true);
    star.holes.push(hubHole);
    spinGroup.add(this.extrudePlate(THREE, star, radius * 0.06, radius * 0.08, materials));

    const hubRingGeometry = new THREE.TorusGeometry(radius * 0.36, radius * 0.06, 8, 24);
    hubRingGeometry.rotateX(Math.PI / 2);
    const hubRing = new THREE.Mesh(hubRingGeometry, materials.edge);
    hubRing.position.y = radius * 0.1;
    spinGroup.add(hubRing);

    for (let pointIndex = 0; pointIndex < pointCount; pointIndex++) {
      const armAngle = (pointIndex / pointCount) * Math.PI * 2;
      const panelLight = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 0.28, radius * 0.04, radius * 0.06),
        materials.glow
      );
      panelLight.position.set(
        Math.cos(armAngle) * radius * 0.62,
        radius * 0.1,
        -Math.sin(armAngle) * radius * 0.62
      );
      panelLight.rotation.y = armAngle;
      spinGroup.add(panelLight);
    }

    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.19, radius * 0.19, radius * 0.24, 20),
      coreMaterial
    );
    spinGroup.add(coreMesh);
    return coreMesh;
  }

  /**
   * Disc: heavy round armored saucer with a raised hull collar and four crescent rim blades.
   * Why: the heaviest form needs the widest, most solid silhouette of the set.
   */
  private buildDiscForm(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    radius: number,
    materials: ChassisMaterials,
    coreMaterial: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    const body = new THREE.Shape();
    body.absarc(0, 0, radius * 0.86, 0, Math.PI * 2, false);
    spinGroup.add(this.extrudePlate(THREE, body, radius * 0.18, radius * 0.1, materials, 16));

    const crescentCount = 4;
    for (let crescentIndex = 0; crescentIndex < crescentCount; crescentIndex++) {
      const startAngle = (crescentIndex / crescentCount) * Math.PI * 2;
      const arcSpan = Math.PI * 0.38;
      // Outer arc hugs the rim and ends in a hooked point; inner arc sits under the body edge
      const crescent = new THREE.Shape();
      crescent.absarc(0, 0, radius * 1.18, startAngle, startAngle + arcSpan, false);
      crescent.absarc(0, 0, radius * 0.8, startAngle + arcSpan * 0.82, startAngle - arcSpan * 0.1, true);
      const crescentPlate = this.extrudePlate(THREE, crescent, radius * 0.03, radius * 0.04, materials, 8);
      crescentPlate.material = [materials.edge, materials.edge];
      spinGroup.add(crescentPlate);
    }

    const collarGeometry = new THREE.TorusGeometry(radius * 0.5, radius * 0.08, 8, 28);
    collarGeometry.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeometry, materials.edge);
    collar.position.y = radius * 0.2;
    spinGroup.add(collar);

    const accentRingGeometry = new THREE.TorusGeometry(radius * 0.72, radius * 0.025, 6, 32);
    accentRingGeometry.rotateX(Math.PI / 2);
    const accentRing = new THREE.Mesh(accentRingGeometry, materials.glow);
    accentRing.position.y = radius * 0.2;
    spinGroup.add(accentRing);

    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.28, radius * 0.34, radius * 0.22, 20),
      coreMaterial
    );
    coreMesh.position.y = radius * 0.2;
    spinGroup.add(coreMesh);
    return coreMesh;
  }

  /**
   * Dagger: single curved blade with a glowing fuller, cross guard, wrapped grip and ring
   * pommel, nose along +X so animateUnitRig can align it with the travel heading.
   */
  private buildDaggerForm(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    radius: number,
    materials: ChassisMaterials,
    coreMaterial: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    const bladeLength = radius * 1.9;
    const bladeWidth = radius * 0.5;
    // Authored span runs from the pommel (-1.16r) to the blade tip (+2.0r). Scaling by
    // DAGGER_FIT_SCALE and shifting by the span midpoint keeps both ends inside the
    // shield dome and role rings (CHASSIS.MAX_EXTENT_RADIUS_MULT).
    const authoredSpanMidpointX = radius * 0.42;
    const centerShiftX = -authoredSpanMidpointX * DAGGER_FIT_SCALE;
    const dagger = new THREE.Group();
    dagger.scale.setScalar(DAGGER_FIT_SCALE);
    dagger.position.x = centerShiftX;
    spinGroup.add(dagger);

    // Belly edge sweeps up into the tip; the spine stays nearly straight (talon profile)
    const blade = new THREE.Shape();
    blade.moveTo(0, -bladeWidth * 0.5);
    blade.quadraticCurveTo(bladeLength * 0.55, -bladeWidth * 0.75, bladeLength, bladeWidth * 0.35);
    blade.quadraticCurveTo(bladeLength * 0.5, bladeWidth * 0.35, 0, bladeWidth * 0.5);
    blade.lineTo(0, -bladeWidth * 0.5);
    const bladePlate = this.extrudePlate(THREE, blade, radius * 0.02, radius * 0.06, materials, 14);
    bladePlate.position.x = radius * 0.05;
    dagger.add(bladePlate);

    const fuller = new THREE.Shape();
    fuller.moveTo(radius * 0.1, -bladeWidth * 0.08);
    fuller.quadraticCurveTo(bladeLength * 0.55, -bladeWidth * 0.25, bladeLength * 0.82, bladeWidth * 0.18);
    fuller.quadraticCurveTo(bladeLength * 0.5, bladeWidth * 0.05, radius * 0.1, bladeWidth * 0.08);
    fuller.lineTo(radius * 0.1, -bladeWidth * 0.08);
    const fullerGeometry = new THREE.ExtrudeGeometry(fuller, {
      depth: FULLER_THICKNESS_RATIO * radius,
      bevelEnabled: false,
      curveSegments: 12
    });
    // Thicker than the beveled blade (0.02r core + 2 x 0.06r bevel) so it shows on both faces
    fullerGeometry.translate(0, 0, -FULLER_THICKNESS_RATIO * radius * 0.5);
    fullerGeometry.rotateX(-Math.PI / 2);
    const fullerMesh = new THREE.Mesh(fullerGeometry, materials.glow);
    fullerMesh.position.x = radius * 0.05;
    dagger.add(fullerMesh);

    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 0.14, radius * 0.16, bladeWidth * 1.9),
      materials.edge
    );
    dagger.add(guard);

    const gripGeometry = new THREE.CylinderGeometry(radius * 0.09, radius * 0.11, radius * 0.75, 8);
    gripGeometry.rotateZ(Math.PI / 2);
    const grip = new THREE.Mesh(gripGeometry, materials.grip);
    grip.position.x = -radius * 0.42;
    dagger.add(grip);

    for (let wrapIndex = 0; wrapIndex < 3; wrapIndex++) {
      const wrapGeometry = new THREE.TorusGeometry(radius * 0.11, radius * 0.025, 6, 12);
      wrapGeometry.rotateY(Math.PI / 2);
      const wrap = new THREE.Mesh(wrapGeometry, materials.edge);
      wrap.position.x = -radius * (0.2 + wrapIndex * 0.2);
      dagger.add(wrap);
    }

    const pommelGeometry = new THREE.TorusGeometry(radius * 0.16, radius * 0.045, 8, 20);
    pommelGeometry.rotateX(Math.PI / 2);
    const pommel = new THREE.Mesh(pommelGeometry, materials.edge);
    pommel.position.x = -radius * 0.95;
    dagger.add(pommel);

    // Role-colored gem seated on the guard
    const coreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 0.14 * DAGGER_FIT_SCALE, 0),
      coreMaterial
    );
    coreMesh.position.set(centerShiftX, radius * 0.14 * DAGGER_FIT_SCALE, 0);
    spinGroup.add(coreMesh);
    return coreMesh;
  }

  /**
   * Sphere: smooth armored orb with a machined equator band and a glowing seam line.
   */
  private buildSphereForm(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    radius: number,
    materials: ChassisMaterials,
    coreMaterial: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    // 0.72r keeps the orb above the Workshop pedestal at the bottom of the hover bob
    const orbRadius = radius * 0.72;
    spinGroup.add(new THREE.Mesh(new THREE.SphereGeometry(orbRadius, 20, 14), materials.face));

    const equatorGeometry = new THREE.TorusGeometry(orbRadius * 1.02, radius * 0.08, 8, 24);
    equatorGeometry.rotateX(Math.PI / 2);
    spinGroup.add(new THREE.Mesh(equatorGeometry, materials.edge));

    for (const seamHeight of [-0.45, 0.45]) {
      const seamRadius = Math.sqrt(1 - seamHeight * seamHeight) * orbRadius * 1.01;
      const seamGeometry = new THREE.TorusGeometry(seamRadius, radius * 0.022, 6, 24);
      seamGeometry.rotateX(Math.PI / 2);
      const seam = new THREE.Mesh(seamGeometry, materials.glow);
      seam.position.y = seamHeight * orbRadius;
      spinGroup.add(seam);
    }

    // Flat role-colored cap seated on the pole (no meridian band crossing it)
    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.2, radius * 0.25, radius * 0.14, 20),
      coreMaterial
    );
    coreMesh.position.y = orbRadius * 0.97;
    spinGroup.add(coreMesh);
    return coreMesh;
  }

  /**
   * Ion-Edge: thin polished disc wrapped in a bright plasma containment ring.
   * Why: the glow ring is the form's identity, so it is the only large emissive part in the set.
   */
  private buildIonEdgeForm(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    radius: number,
    materials: ChassisMaterials,
    coreMaterial: THREE.MeshStandardMaterial
  ): THREE.Mesh {
    const plate = new THREE.Shape();
    plate.absarc(0, 0, radius * 0.88, 0, Math.PI * 2, false);
    const discPlate = this.extrudePlate(THREE, plate, radius * 0.05, radius * 0.07, materials, 20);
    discPlate.material = [materials.edge, materials.edge];
    spinGroup.add(discPlate);

    const domeGeometry = new THREE.SphereGeometry(radius * 0.42, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeometry.scale(1, 0.35, 1);
    const dome = new THREE.Mesh(domeGeometry, materials.face);
    dome.position.y = radius * 0.06;
    spinGroup.add(dome);

    const plasmaRingGeometry = new THREE.TorusGeometry(radius * 1.0, radius * 0.07, 8, 40);
    plasmaRingGeometry.rotateX(Math.PI / 2);
    spinGroup.add(new THREE.Mesh(plasmaRingGeometry, materials.glow));

    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, radius * 0.24, 20),
      coreMaterial
    );
    coreMesh.position.y = radius * 0.12;
    spinGroup.add(coreMesh);
    return coreMesh;
  }

  private buildEnemyChassis(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    profile: UnitVisualProfile
  ): { coreMesh: THREE.Mesh; baseEmissiveHex: number; baseEmissiveIntensity: number } {
    const r = Math.max(10, profile.radius);
    const archetype = profile.archetype ?? 'GUARDIAN_UNIT';
    const colors =
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES[archetype] ??
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES.GUARDIAN_UNIT;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colors.body,
      metalness: 0.62,
      roughness: 0.36,
      flatShading: true
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.8,
      roughness: 0.3,
      flatShading: true
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: colors.accent,
      emissive: colors.accent,
      emissiveIntensity: 0.42,
      metalness: 0.48,
      roughness: 0.28,
      flatShading: true
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: colors.core,
      emissive: colors.core,
      emissiveIntensity: 0.95,
      metalness: 0.22,
      roughness: 0.2,
      flatShading: true
    });

    if (archetype === 'SCYTHE_DRONE') {
      const fuselage = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.72, 0), bodyMat);
      fuselage.scale.set(1.42, 0.5, 0.82);
      spinGroup.add(fuselage);

      const spine = new THREE.Mesh(new THREE.BoxGeometry(r * 1.1, 2.2, 2.8), trimMat);
      spine.position.y = 2.0;
      spinGroup.add(spine);

      for (const side of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, 1.4, r * 0.52), trimMat);
        strut.position.set(0, 0, side * r * 0.56);
        spinGroup.add(strut);

        const sickleGeo = new THREE.ConeGeometry(r * 0.24, r * 1.68, 3);
        sickleGeo.rotateZ(-Math.PI / 2);
        const sickle = new THREE.Mesh(sickleGeo, accentMat);
        sickle.position.set(r * 0.34, 0, side * r * 0.82);
        sickle.rotation.y = side * 0.42;
        spinGroup.add(sickle);
      }
    } else if (archetype === 'PHALANX_TANK') {
      const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, 9.5, r * 1.42), bodyMat);
      spinGroup.add(lowerHull);

      for (const side of [-1, 1]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, 5.5, 3.2), trimMat);
        skirt.position.set(0, -1.5, side * r * 0.78);
        spinGroup.add(skirt);
      }

      const prow = new THREE.Mesh(new THREE.BoxGeometry(4.8, 12.2, r * 1.58), accentMat);
      prow.position.set(r * 0.82, 0.4, 0);
      prow.rotation.z = -0.24;
      spinGroup.add(prow);

      const turret = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.58, 5.5, 6), trimMat);
      turret.position.y = 7.2;
      spinGroup.add(turret);

      for (const side of [-1, 1]) {
        const barrel = new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, 1.8, 1.8), accentMat);
        barrel.position.set(r * 0.62, 7.4, side * 3.0);
        spinGroup.add(barrel);
      }
    } else if (archetype === 'CARRIER') {
      // Flat barge hull with a glowing launch bay and two side pontoons: reads as "slow hangar", not a gunship.
      const hull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.7, 6, r * 1.2), bodyMat);
      spinGroup.add(hull);

      const bay = new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, 1.6, r * 0.7), coreMat);
      bay.position.y = 3.4;
      spinGroup.add(bay);

      for (const side of [-1, 1]) {
        const pontoon = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, 4, 4), trimMat);
        pontoon.position.set(0, -0.5, side * r * 0.78);
        spinGroup.add(pontoon);

        const fin = new THREE.Mesh(new THREE.ConeGeometry(2.4, r * 0.9, 4), accentMat);
        fin.rotation.z = -Math.PI / 2;
        fin.position.set(r * 0.9, 0.5, side * r * 0.5);
        spinGroup.add(fin);
      }
    } else if (archetype === 'STALKER') {
      // Low arrowhead with two swept claw blades: reads as "fast predator", not a gunship.
      const wedgeGeo = new THREE.ConeGeometry(r * 0.78, r * 2.2, 3);
      wedgeGeo.rotateZ(-Math.PI / 2);
      const wedge = new THREE.Mesh(wedgeGeo, bodyMat);
      wedge.scale.set(1, 0.4, 1);
      spinGroup.add(wedge);

      for (const side of [-1, 1]) {
        const clawGeo = new THREE.ConeGeometry(r * 0.2, r * 1.5, 3);
        clawGeo.rotateZ(-Math.PI / 2);
        const claw = new THREE.Mesh(clawGeo, accentMat);
        claw.position.set(r * 0.8, 0, side * r * 0.62);
        claw.rotation.y = side * 0.5;
        spinGroup.add(claw);
      }
    } else if (archetype === 'EMP_WARDEN') {
      const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.74, 0), bodyMat);
      obelisk.scale.set(0.84, 1.95, 0.84);
      spinGroup.add(obelisk);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, 3.0, 6), trimMat);
      spinGroup.add(collar);

      const coilGeo = new THREE.TorusGeometry(r * 1.12, 2.0, 6, 18);
      coilGeo.rotateX(Math.PI / 2);
      const coil = new THREE.Mesh(coilGeo, coreMat);
      spinGroup.add(coil);

      for (let i = 0; i < 3; i++) {
        const pylon = new THREE.Mesh(new THREE.ConeGeometry(3.0, 13.5, 4), accentMat);
        const angle = (i * Math.PI * 2) / 3;
        pylon.position.set(Math.cos(angle) * r * 0.92, 2.2, Math.sin(angle) * r * 0.92);
        spinGroup.add(pylon);
      }
    } else {
      // GUARDIAN_UNIT: armored hex carapace + twin articulated weapon pods + barrel emitters
      const carapace = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.84, r * 0.96, 8.2, 6), bodyMat);
      spinGroup.add(carapace);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(r * 0.95, 2.8, r * 0.5), trimMat);
      crest.position.y = 5.0;
      spinGroup.add(crest);

      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(r * 1.05, 4.4, 4.4), trimMat);
        pod.position.set(r * 0.3, 1.5, side * r * 0.82);
        spinGroup.add(pod);

        const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, r * 0.55, 6), accentMat);
        muzzle.rotation.z = Math.PI / 2;
        muzzle.position.set(r * 0.92, 1.5, side * r * 0.82);
        spinGroup.add(muzzle);
      }
    }

    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.34, 0), coreMat);
    coreMesh.position.set(archetype === 'EMP_WARDEN' ? 0 : r * 0.36, archetype === 'PHALANX_TANK' ? 11.2 : 4.6, 0);
    spinGroup.add(coreMesh);

    return { coreMesh, baseEmissiveHex: colors.core, baseEmissiveIntensity: 0.95 };
  }

  private buildRoleRing(
    THREE: ThreeModule,
    profile: UnitVisualProfile,
    radius: number
  ): THREE.Mesh | null {
    if (profile.entityType !== 'PLAYER') return null;

    if (profile.squadRole === 'MASTER') {
      const ringGeo = new THREE.TorusGeometry(radius * 1.44, 1.5, 6, 18);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.ROLES.MASTER,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);

      const crown = new THREE.Mesh(
        new THREE.OctahedronGeometry(3.6, 0),
        new THREE.MeshBasicMaterial({
          color: ARENA_3D_CONFIG.PALETTE.ROLES.MASTER
        })
      );
      crown.position.y = 14;
      ringMesh.add(crown);
      return ringMesh;
    }

    if (profile.squadRole === 'SLAVE') {
      const ringGeo = new THREE.TorusGeometry(radius * 1.32, 0.95, 5, 14);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.ROLES.SLAVE,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });
      return new THREE.Mesh(ringGeo, ringMat);
    }

    return null;
  }

  private applyChassisOpacity(group: THREE.Group, opacity: number): void {
    const isTranslucent = opacity < 0.99;
    group.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const materialProp = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (!materialProp) return;
      // Extruded chassis plates carry a [face, edge] material pair
      const materials = Array.isArray(materialProp) ? materialProp : [materialProp];
      for (const mat of materials) {
        if (!('opacity' in mat)) continue;
        if (mat.transparent !== isTranslucent) {
          // three.js bakes OPAQUE into the shader program; toggling transparency needs a recompile
          mat.transparent = isTranslucent;
          mat.needsUpdate = true;
        }
        if (mat.opacity !== opacity) {
          mat.opacity = opacity;
        }
      }
    });
  }
}
