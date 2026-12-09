import type * as THREE from 'three';
import {
  AABB,
  ArenaHazardZone,
  CombatEntity,
  CombatEvent,
  DamageType,
  EnemyArchetype,
  Projectile,
  PulseEffect,
  SquadRole
} from './combat-model';
import { FormDesign } from './hardware-model';

/**
 * Supported orthographic camera views for the 3D combat diorama.
 */
export type CameraMode = 'ISO' | 'TOP';

/**
 * Canonical player chassis geometry shapes matching HardwareInventory FormDesigns.
 */
export type FormShape = FormDesign['shape'];

/**
 * Pure visual configuration shared between CombatArena and HardwareWorkshop turntable.
 * Decouples 3D mesh construction from simulation physics and store structures.
 */
export interface UnitVisualProfile {
  entityType: 'PLAYER' | 'ENEMY';
  formShape?: FormShape;
  hullTier?: number;
  damageType: DamageType;
  squadRole?: SquadRole;
  archetype?: EnemyArchetype;
  hasShieldCap: boolean;
  radius: number;
  baseColor: string;
}

/**
 * Hybrid procedural/asset visual rig contract.
 * Exposes standardized animation and VFX anchors so future .glb models can swap in
 * without rewriting animation, status cues, or ribbon trail logic.
 */
export interface UnitVisualRig {
  readonly root: THREE.Group;
  readonly spinGroup: THREE.Group;
  readonly coreMesh: THREE.Mesh;
  readonly shieldMesh: THREE.Mesh;
  readonly immunityRingMesh: THREE.Mesh;
  readonly trailAnchor: THREE.Object3D;
  readonly roleRingMesh: THREE.Mesh | null;
  readonly chaosRingMesh: THREE.Mesh | null;
  readonly shadowMesh: THREE.Mesh;
  readonly baseEmissiveHex: number;
  readonly baseEmissiveIntensity: number;
  readonly profileKey: string;
  dispose(): void;
}

/**
 * Complete snapshot passed to ThreeArenaRendererService each animation frame.
 */
export interface ArenaRenderFrame {
  entities: CombatEntity[];
  obstacles: AABB[];
  hazards: ArenaHazardZone[];
  projectiles: Projectile[];
  pulses: PulseEffect[];
  combatEvents?: CombatEvent[];
  showTacticalOverlays: boolean;
  cameraMode: CameraMode;
  timeElapsed: number;
  deltaTime: number;
  isPaused?: boolean;
}
