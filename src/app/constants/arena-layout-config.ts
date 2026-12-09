import { ArenaPropKind, ArenaTemplateId } from '../models/combat-model';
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

/**
 * How a recipe is placed: `MIRRORED` also emits a twin reflected across the vertical midline,
 * `CENTERED` stays on the midline.
 */
export type ArenaPropSymmetry = 'MIRRORED' | 'CENTERED';

/** One cover piece in a template, in arena coordinates before jitter. */
export interface ArenaPropRecipe {
  propKind: ArenaPropKind;
  x: number;
  y: number;
  width: number;
  height: number;
  symmetry: ArenaPropSymmetry;
}

/** Tunable parameters for seeded procedural arena layouts (core_mechanics.md Section 8.16). */
export const ARENA_LAYOUT_CONFIG = {
  MAX_ENTITY_RADIUS,
  MIN_OBSTACLE_GAP: 2 * MAX_ENTITY_RADIUS + COMBAT_CONFIG.CONTEXT_STEERING.OBSTACLE_CLEARANCE_MARGIN,
  SPAWN_BAND_DEPTH: 150,
  POSITION_JITTER: 12,
  SIZE_JITTER_RATIO: 0.12,
  MAX_LAYOUT_ATTEMPTS: 8,
  PATH_GRID_CELL: 10,
  PATH_PROBE_XS: [160, 400, 640],
  PATH_PROBE_YS: [90, 720],
  PROP_Z_HEIGHT: {
    ZENITH_PYLON: 72,
    RUINED_PILLAR: 58,
    INDUSTRIAL_CRATE: 44
  } as Record<ArenaPropKind, number>,
  FNV_OFFSET_BASIS: 2166136261,
  FNV_PRIME: 16777619
} as const;

/** Pick order for `floor(rng() * 4)`; changing it reshuffles every existing seed. */
export const ARENA_TEMPLATE_ORDER: readonly ArenaTemplateId[] = [
  'CORRIDOR',
  'CROSSFIRE',
  'CHOKEPOINT',
  'COURTYARD'
];

/** Player-facing template names for the arena HUD. */
export const ARENA_TEMPLATE_LABELS: Record<ArenaTemplateId, string> = {
  CORRIDOR: 'Corridor',
  CROSSFIRE: 'Crossfire',
  CHOKEPOINT: 'Chokepoint',
  COURTYARD: 'Courtyard'
};

/**
 * Base prop recipes per template. Every base layout satisfies the Section 8.16 validity rules on
 * its own, which is what makes the unjittered fallback safe.
 */
export const ARENA_TEMPLATES: Record<ArenaTemplateId, readonly ArenaPropRecipe[]> = {
  CORRIDOR: [
    { propKind: 'INDUSTRIAL_CRATE', x: 250, y: 170, width: 44, height: 170, symmetry: 'MIRRORED' },
    { propKind: 'INDUSTRIAL_CRATE', x: 250, y: 460, width: 44, height: 170, symmetry: 'MIRRORED' },
    { propKind: 'ZENITH_PYLON', x: 110, y: 380, width: 40, height: 40, symmetry: 'MIRRORED' },
    { propKind: 'RUINED_PILLAR', x: 375, y: 190, width: 50, height: 50, symmetry: 'CENTERED' },
    { propKind: 'RUINED_PILLAR', x: 375, y: 560, width: 50, height: 50, symmetry: 'CENTERED' }
  ],
  CROSSFIRE: [
    { propKind: 'INDUSTRIAL_CRATE', x: 120, y: 200, width: 130, height: 40, symmetry: 'MIRRORED' },
    { propKind: 'INDUSTRIAL_CRATE', x: 120, y: 560, width: 130, height: 40, symmetry: 'MIRRORED' },
    { propKind: 'ZENITH_PYLON', x: 230, y: 370, width: 40, height: 60, symmetry: 'MIRRORED' },
    { propKind: 'RUINED_PILLAR', x: 370, y: 260, width: 60, height: 60, symmetry: 'CENTERED' },
    { propKind: 'RUINED_PILLAR', x: 370, y: 480, width: 60, height: 60, symmetry: 'CENTERED' }
  ],
  CHOKEPOINT: [
    { propKind: 'INDUSTRIAL_CRATE', x: 90, y: 375, width: 245, height: 50, symmetry: 'MIRRORED' },
    { propKind: 'ZENITH_PYLON', x: 290, y: 235, width: 40, height: 40, symmetry: 'MIRRORED' },
    { propKind: 'ZENITH_PYLON', x: 290, y: 525, width: 40, height: 40, symmetry: 'MIRRORED' },
    { propKind: 'RUINED_PILLAR', x: 130, y: 200, width: 70, height: 70, symmetry: 'MIRRORED' },
    { propKind: 'RUINED_PILLAR', x: 130, y: 530, width: 70, height: 70, symmetry: 'MIRRORED' }
  ],
  COURTYARD: [
    { propKind: 'RUINED_PILLAR', x: 200, y: 190, width: 110, height: 60, symmetry: 'MIRRORED' },
    { propKind: 'RUINED_PILLAR', x: 200, y: 550, width: 110, height: 60, symmetry: 'MIRRORED' },
    { propKind: 'INDUSTRIAL_CRATE', x: 200, y: 320, width: 44, height: 160, symmetry: 'MIRRORED' },
    { propKind: 'ZENITH_PYLON', x: 90, y: 380, width: 40, height: 40, symmetry: 'MIRRORED' }
  ]
};
