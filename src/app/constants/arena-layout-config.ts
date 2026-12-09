import {
  ArenaDensity,
  ArenaHazardKind,
  ArenaPropKind,
  ArenaSymmetry,
  ArenaTemplateId
} from '../models/combat-model';
import { COMBAT_CONFIG } from './combat-config';
import { ENEMY_TEMPLATES } from './enemy-templates';

/** Player drones share one collision radius (ShurikenStatsService). */
const PLAYER_ENTITY_RADIUS = 12;

/**
 * Largest collision radius of any unit that can enter the arena. Derived from the templates so a
 * bigger future archetype automatically widens the gap rule instead of silently sealing lanes.
 */
const MAX_ENTITY_RADIUS = Math.max(
  PLAYER_ENTITY_RADIUS,
  ...Object.values(ENEMY_TEMPLATES).map((template) => template.radius)
);

/** Size class of a cover piece. It limits which prop kinds can dress the piece. */
export type ArenaPropRole = 'WALL' | 'BLOCK' | 'COLUMN';

/** Scatter piece shapes. Compound shapes are several touching boxes that act as one solid. */
export type ArenaPieceShape = 'SINGLE' | 'L_WALL' | 'T_WALL' | 'CLUSTER' | 'STAIR';

/** One structural box of a skeleton, in full-arena coordinates before jitter. */
export interface ArenaSkeletonRecipe {
  role: ArenaPropRole;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Inclusive numeric range `[min, max]` for seeded rolls. */
export type NumericRange = readonly [number, number];

/** Tunable parameters for seeded procedural arena layouts (core_mechanics.md Section 8.16). */
export const ARENA_LAYOUT_CONFIG = {
  MAX_ENTITY_RADIUS,
  MIN_OBSTACLE_GAP: 2 * MAX_ENTITY_RADIUS + COMBAT_CONFIG.CONTEXT_STEERING.OBSTACLE_CLEARANCE_MARGIN,
  SPAWN_BAND_DEPTH: 150,
  PATH_GRID_CELL: 10,
  PATH_PROBE_XS: [160, 400, 640],
  PATH_PROBE_YS: [90, 720],

  SYMMETRY_WEIGHTS: { MIRROR_X: 0.4, ROTATIONAL: 0.3, NONE: 0.3 } as Record<ArenaSymmetry, number>,
  DENSITY_BOX_BUDGETS: {
    SPARSE: [5, 7],
    MEDIUM: [8, 10],
    DENSE: [11, 14]
  } as Record<ArenaDensity, NumericRange>,

  SKELETON_POSITION_JITTER: 24,
  SKELETON_SIZE_JITTER_RATIO: 0.2,
  MAX_SKELETON_ATTEMPTS: 4,
  MAX_SCATTER_ATTEMPTS: 80,

  SHAPE_WEIGHTS: {
    SINGLE: 0.4,
    L_WALL: 0.15,
    T_WALL: 0.1,
    CLUSTER: 0.2,
    STAIR: 0.15
  } as Record<ArenaPieceShape, number>,
  SINGLE_ROLE_WEIGHTS: { WALL: 0.35, BLOCK: 0.4, COLUMN: 0.25 } as Record<ArenaPropRole, number>,
  ROLE_SIZES: {
    WALL: { long: [90, 170], short: [34, 48] },
    BLOCK: { long: [50, 90], short: [40, 80] },
    COLUMN: { long: [34, 48], short: [34, 48] }
  } as Record<ArenaPropRole, { long: NumericRange; short: NumericRange }>,
  ROLE_PROP_KINDS: {
    WALL: ['INDUSTRIAL_CRATE', 'BARRIER_FENCE'],
    BLOCK: ['RUINED_PILLAR', 'WRECKED_VEHICLE', 'INDUSTRIAL_CRATE'],
    COLUMN: ['ZENITH_PYLON', 'SERVER_RACK']
  } as Record<ArenaPropRole, readonly ArenaPropKind[]>,

  ARM_THICKNESS: [36, 46] as NumericRange,
  L_PRIMARY_ARM_LENGTH: [90, 150] as NumericRange,
  L_SECONDARY_ARM_LENGTH: [70, 130] as NumericRange,
  CLUSTER_BOX_SIZE: [36, 50] as NumericRange,
  CLUSTER_PROP_KINDS: ['INDUSTRIAL_CRATE', 'SERVER_RACK'] as readonly ArenaPropKind[],
  STAIR_BOX_SIZE: [40, 50] as NumericRange,
  STAIR_STEP_RATIO: 0.6,
  STAIR_PROP_KINDS: ['INDUSTRIAL_CRATE', 'RUINED_PILLAR'] as readonly ArenaPropKind[],

  PROP_Z_HEIGHT: {
    SERVER_RACK: 64,
    ZENITH_PYLON: 72,
    RUINED_PILLAR: 58,
    INDUSTRIAL_CRATE: 44,
    BARRIER_FENCE: 40,
    WRECKED_VEHICLE: 36
  } as Record<ArenaPropKind, number>,
  FNV_OFFSET_BASIS: 2166136261,
  FNV_PRIME: 16777619
} as const;

/**
 * Tunable parameters for seeded hazard zones (core_mechanics.md Section 8.17). Zones roll after all
 * cover, so these values never change an existing seed's cover.
 */
export const ARENA_HAZARD_CONFIG = {
  /** Total zones per layout, twins included. */
  ZONE_BUDGET: [2, 4] as NumericRange,
  KIND_WEIGHTS: { EMP_JAMMER: 0.5, GRAVITY_WELL: 0.5 } as Record<ArenaHazardKind, number>,
  RADIUS: {
    EMP_JAMMER: [60, 85],
    GRAVITY_WELL: [55, 80]
  } as Record<ArenaHazardKind, NumericRange>,
  /** Clear floor between two zone edges, so a full-size unit always has a lane between them. */
  ZONE_GAP: ARENA_LAYOUT_CONFIG.MIN_OBSTACLE_GAP,
  MAX_HAZARD_ATTEMPTS: 40
} as const;

/** Player-facing hazard names for the arena HUD. */
export const ARENA_HAZARD_LABELS: Record<ArenaHazardKind, string> = {
  EMP_JAMMER: 'jammer',
  GRAVITY_WELL: 'gravity well'
};

/** Pick order for the skeleton roll; changing it reshuffles every existing seed. */
export const ARENA_TEMPLATE_ORDER: readonly ArenaTemplateId[] = [
  'CORRIDOR',
  'CROSSFIRE',
  'CHOKEPOINT',
  'COURTYARD',
  'OPEN_FIELD'
];

/** Pick order for the density roll. */
export const ARENA_DENSITY_ORDER: readonly ArenaDensity[] = ['SPARSE', 'MEDIUM', 'DENSE'];

/** Player-facing skeleton names for the arena HUD. */
export const ARENA_TEMPLATE_LABELS: Record<ArenaTemplateId, string> = {
  CORRIDOR: 'Corridor',
  CROSSFIRE: 'Crossfire',
  CHOKEPOINT: 'Chokepoint',
  COURTYARD: 'Courtyard',
  OPEN_FIELD: 'Open field'
};

/** Player-facing density names for the arena HUD. */
export const ARENA_DENSITY_LABELS: Record<ArenaDensity, string> = {
  SPARSE: 'sparse cover',
  MEDIUM: 'medium cover',
  DENSE: 'dense cover'
};

/**
 * Full-arena skeleton recipes. Each list is both mirror- and rotation-symmetric, which is what
 * lets a symmetric roll generate only the source half and rebuild the rest from twins.
 */
export const ARENA_SKELETONS: Record<ArenaTemplateId, readonly ArenaSkeletonRecipe[]> = {
  CORRIDOR: [
    { role: 'WALL', x: 250, y: 170, width: 44, height: 170 },
    { role: 'WALL', x: 506, y: 170, width: 44, height: 170 },
    { role: 'WALL', x: 250, y: 460, width: 44, height: 170 },
    { role: 'WALL', x: 506, y: 460, width: 44, height: 170 }
  ],
  CROSSFIRE: [
    { role: 'WALL', x: 120, y: 200, width: 130, height: 40 },
    { role: 'WALL', x: 550, y: 200, width: 130, height: 40 },
    { role: 'WALL', x: 120, y: 560, width: 130, height: 40 },
    { role: 'WALL', x: 550, y: 560, width: 130, height: 40 },
    { role: 'BLOCK', x: 370, y: 260, width: 60, height: 60 },
    { role: 'BLOCK', x: 370, y: 480, width: 60, height: 60 }
  ],
  CHOKEPOINT: [
    { role: 'WALL', x: 90, y: 375, width: 245, height: 50 },
    { role: 'WALL', x: 465, y: 375, width: 245, height: 50 }
  ],
  COURTYARD: [
    { role: 'BLOCK', x: 200, y: 190, width: 110, height: 60 },
    { role: 'BLOCK', x: 490, y: 190, width: 110, height: 60 },
    { role: 'BLOCK', x: 200, y: 550, width: 110, height: 60 },
    { role: 'BLOCK', x: 490, y: 550, width: 110, height: 60 }
  ],
  OPEN_FIELD: []
};
