import { COMBAT_CONFIG } from './combat-config';
import { DamageType, EnemyArchetype, SquadRole } from '../models/combat-model';
import type { ExhaustProfile, HullFinish } from '../models/visual-rig-model';

/**
 * Centralized tunable configuration for the Wave 6 Three.js 3/4 Isometric Diorama,
 * procedural UnitVisualRig animations, and pooled 3D combat VFX.
 * Avoids hardcoded magic numbers across renderer, mesh factory, and VFX services.
 */
export const ARENA_3D_CONFIG = {
  /** Arena half-extent used to center 800x800 simulation space around world origin (0, 0, 0). */
  WORLD_HALF_SIZE: COMBAT_CONFIG.ARENA_SIZE / 2,

  /** Background & floor palette tuned for cyberpunk neon contrast without heavy bloom. */
  SCENE: {
    BACKGROUND_HEX: 0x050711,
    FLOOR_HEX: 0x0b1120,
    FLOOR_GRID_PRIMARY_HEX: 0x1e3a5f,
    FLOOR_GRID_SECONDARY_HEX: 0x111d32,
    FLOOR_GRID_DIVISIONS: 16,
    BORDER_GLOW_HEX: 0x22d3ee,
    OBSTACLE_TRIM_HEX: 0x22d3ee,
    OBSTACLE_TRIM_OPACITY: 0.72,
    MAX_DEVICE_PIXEL_RATIO: 2
  },

  /** Compound beveled cover props for procedural arena layouts (core_mechanics.md Section 8.16). */
  PROPS: {
    BEVEL_SIZE: 2.5,
    /** Faces meeting at a sharper angle than this get neon trim; skips the shallow bevel seams. */
    TRIM_EDGE_THRESHOLD_DEGREES: 30,
    ACCENT_THICKNESS: 1.5,
    PYLON_STRIP_WIDTH: 4,
    PYLON_STRIP_MARGIN: 6,
    PYLON_EMITTER_HEIGHT: 6,
    PYLON_EMITTER_INSET_RATIO: 0.25,
    CRATE_MODULE_LENGTH: 42,
    CRATE_MODULE_GAP: 2,
    CRATE_SHORT_HEIGHT_RATIO: 0.8,
    CRATE_BAND_HEIGHT: 3,
    CRATE_BAND_HEIGHT_RATIO: 0.45,
    PILLAR_BASE_HEIGHT_RATIO: 0.68,
    PILLAR_TOP_FOOTPRINT_RATIO: 0.6,
    PILLAR_SCAR_HEIGHT: 1.5,
    VEHICLE_CHASSIS_HEIGHT_RATIO: 0.55,
    VEHICLE_CABIN_START_RATIO: 0.25,
    VEHICLE_CABIN_END_RATIO: 0.7,
    VEHICLE_CABIN_INSET_RATIO: 0.15,
    VEHICLE_LIGHT_WIDTH_RATIO: 0.6,
    VEHICLE_LIGHT_HEIGHT_RATIO: 0.3,
    VEHICLE_LIGHT_HEIGHT: 3,
    RACK_LED_ROW_SPACING: 10,
    RACK_LED_MARGIN: 6,
    RACK_LED_WIDTH_RATIO: 0.7,
    RACK_LED_HEIGHT: 1.5,
    FENCE_POST_SPACING: 24,
    FENCE_POST_LENGTH: 6,
    FENCE_PANEL_INSET_RATIO: 0.3,
    FENCE_PANEL_HEIGHT_RATIO: 0.85,
    FENCE_RAIL_HEIGHT: 3,
    BODY_HEX: {
      ZENITH_PYLON: 0x1b2640,
      INDUSTRIAL_CRATE: 0x2a2f3a,
      RUINED_PILLAR: 0x2b2f38,
      WRECKED_VEHICLE: 0x3b302b,
      SERVER_RACK: 0x111827,
      BARRIER_FENCE: 0x374151,
      DEFAULT: 0x1e293b
    },
    ACCENT_HEX: {
      ZENITH_PYLON: 0x22d3ee,
      INDUSTRIAL_CRATE: 0xf59e0b,
      RUINED_PILLAR: 0xf43f5e,
      WRECKED_VEHICLE: 0xfb7185,
      SERVER_RACK: 0x34d399,
      BARRIER_FENCE: 0xfacc15,
      DEFAULT: 0x334155
    },
    ACCENT_EMISSIVE_INTENSITY: 0.85
  },

  /** Orthographic camera framing presets (oblique ~15deg yaw ISO vs strict top-down TOP). */
  CAMERA: {
    ISO_POSITION: { x: 155, y: 540, z: 540 },
    ISO_FRUSTUM_HALF_SIZE: 525,
    TOP_POSITION: { x: 0, y: 860, z: 2.0 },
    TOP_FRUSTUM_HALF_SIZE: 450,
    NEAR_PLANE: 1,
    FAR_PLANE: 2400,
    TRANSITION_LERP_SPEED: 9.0
  },

  /** Three-point diorama lighting (key + hemisphere fill + cool cyan rim). */
  LIGHTING: {
    AMBIENT_HEX: 0x475569,
    AMBIENT_INTENSITY: 1.0,
    HEMI_SKY_HEX: 0x7dd3fc,
    HEMI_GROUND_HEX: 0x0f172a,
    HEMI_INTENSITY: 0.85,
    KEY_HEX: 0xf8fafc,
    KEY_INTENSITY: 1.35,
    KEY_POSITION: { x: 260, y: 520, z: 320 },
    RIM_HEX: 0x22d3ee,
    RIM_INTENSITY: 1.15,
    RIM_POSITION: { x: -340, y: 240, z: -280 }
  },

  /** Procedural rig animation parameters. */
  ANIMATION: {
    RIG_VISUAL_SCALE: 1.45,
    PLAYER_BASE_SPIN_RAD_PER_SEC: 2.8,
    PLAYER_SPEED_SPIN_FACTOR: 0.032,
    ENEMY_BASE_SPIN_RAD_PER_SEC: 0.8,
    HOVER_BOB_AMPLITUDE: 3.5,
    HOVER_BOB_FREQUENCY: 3.6,
    MAX_VELOCITY_TILT_RAD: 0.61,
    ENEMY_MAX_TILT_RAD: 0.28,
    VELOCITY_TILT_SPEED_REF: 360,
    STRIKE_DIVE_PITCH_BOOST: 1.25,
    MAX_TURN_BANK_RAD: 0.61,
    TURN_BANK_ACCEL_REF: 900,
    FPV_TILT_LERP_SPEED: 14.0,
    POWER_DOWN_DROOP_Y: 14,
    POWER_DOWN_PITCH_RAD: 0.42,
    ENEMY_DEFAULT_ELEVATION: 14,
    WRECK_ELEVATION: 2,
    WRECK_PITCH_RAD: 0.45,
    WRECK_ROLL_RAD: 0.55,
    STUN_ROLL_JITTER_RAD: 0.12,
    /** Gap kept between the lowest tilted chassis vertex and the floor in wreck/power-down poses. */
    FLOOR_CLEARANCE_MARGIN: 0.5,
    WITHDRAWN_OPACITY: 0.28,
    CHAOS_FLICKER_HZ: 10,
    SHIELD_PULSE_SPEED: 4.5,
    HIT_FLASH_EMISSIVE_HEX: 0xffffff,
    HIT_FLASH_EMISSIVE_INTENSITY: 1.8
  },

  /** Visual tint palettes mapped from domain models. */
  PALETTE: {
    ROLES: {
      SOLO: 0x06b6d4,
      MASTER: 0xf59e0b,
      SLAVE: 0xa78bfa
    } as Record<SquadRole, number>,

    DAMAGE_ACCENTS: {
      SLASHING: 0x38bdf8,
      KINETIC: 0xf59e0b,
      ENERGY: 0xf43f5e,
      EMP: 0x22d3ee
    } as Record<DamageType, number>,

    /**
     * Player chassis material slots (docs/game_design.md §9.1 Drone Art Style).
     * Faces stay dark gunmetal, beveled edges carry the Hull finish, and only small
     * glow parts carry the Blade damage accent, so a squad never reads as one emissive blob.
     */
    CHASSIS: {
      FACE_HEX: 0x2a313b,
      FACE_METALNESS: 0.8,
      FACE_ROUGHNESS: 0.45,
      GRIP_HEX: 0x18181b,
      GLOW_EMISSIVE_INTENSITY: 1.6,
      /** Accent parts of plain (non-glowing) blades keep their color but barely emit. */
      DIM_GLOW_EMISSIVE_INTENSITY: 0.15,
      /** Strength of the procedural studio reflection map on player chassis metal. */
      ENV_MAP_INTENSITY: 0.9,
      /**
       * Upper bound per whole player rig (chassis, core, and root overlays: shield dome,
       * role/chaos/immunity rings, shadow) so 5 drones stay cheap on phones.
       */
      MAX_TRIANGLES: 3000,
      /** Chassis material slots (face, edge, glow, grip); the role core is separate. */
      MAX_MATERIAL_SLOTS: 4,
      /**
       * Max distance of any chassis vertex from the rig center, as a multiple of the visual
       * radius. Stays inside the smallest overlay (Follower ring at 1.32x) and the shield dome.
       */
      MAX_EXTENT_RADIUS_MULT: 1.3
    },

    /** Chassis edge metal per Hull finish: progression from rusty scrap to near-black neutronium. */
    HULL_FINISHES: {
      scrap: { hex: 0x8a5a3c, metalness: 0.55, roughness: 0.72 },
      carbon: { hex: 0x4b5563, metalness: 0.4, roughness: 0.5 },
      durasteel: { hex: 0xb8c4d4, metalness: 0.9, roughness: 0.18 },
      tungsten: { hex: 0x7d8794, metalness: 0.95, roughness: 0.3 },
      neutronium: { hex: 0x2e2a45, metalness: 1.0, roughness: 0.1 }
    } as Record<HullFinish, { hex: number; metalness: number; roughness: number }>,

    ARCHETYPES: {
      SCYTHE_DRONE: { body: 0xbe123c, accent: 0xfb7185, core: 0xfda4af },
      GUARDIAN_UNIT: { body: 0x991b1b, accent: 0xef4444, core: 0xfca5a5 },
      PHALANX_TANK: { body: 0x7f1d1d, accent: 0xdc2626, core: 0xf97316 },
      EMP_WARDEN: { body: 0x581c87, accent: 0xa855f7, core: 0x22d3ee },
      CARRIER: { body: 0x92400e, accent: 0xf59e0b, core: 0xfde68a },
      STALKER: { body: 0x450a0a, accent: 0xff2d55, core: 0xffe4e6 }
    } as Record<EnemyArchetype, { body: number; accent: number; core: number }>,

    SHIELD_HEX: 0x38bdf8,
    IMMUNITY_HEX: 0x67e8f9,
    CHAOS_HEX: 0xf0abfc,
    TETHER_HEX: 0xf59e0b,
    /** Hostile Stalker lock line; hostile hues stay red per core_mechanics 8.19.3. */
    STALKER_LOCK_HEX: 0xff2d55,
    WRECK_HEX: 0x475569,
    PROJECTILE_ENERGY_HEX: 0xfacc15,
    PROJECTILE_KINETIC_HEX: 0xf8fafc,
    PROJECTILE_SLASHING_HEX: 0x38bdf8
  },

  /** Workshop live turntable settings. */
  TURNTABLE: {
    CAMERA_POSITION: { x: 44, y: 34, z: 54 },
    CAMERA_LOOK_AT: { x: 0, y: 2, z: 0 },
    FRUSTUM_HALF_SIZE: 30,
    AUTO_ROTATE_RAD_PER_SEC: 0.75,
    DRAG_SENSITIVITY: 0.012
  },

  /** Pooled VFX budgets, FPV strike trails, slash-arcs, and micro hit-stop tuning. */
  VFX: {
    /** Ribbon buffer size; the longest exhaust preset must fit inside it. */
    TRAIL_POINTS: 26,
    /**
     * Per-engine exhaust presets (core_mechanics.md §8.2). lengthPoints caps the ribbon
     * history, widthMult and opacityMult scale the speed-driven base width and opacity.
     */
    EXHAUST_PROFILES: {
      standard: { lengthPoints: 18, widthMult: 1.0, opacityMult: 1.0 },
      heavy: { lengthPoints: 10, widthMult: 1.45, opacityMult: 0.7 },
      overdrive: { lengthPoints: 26, widthMult: 1.25, opacityMult: 1.25 },
      baffled: { lengthPoints: 8, widthMult: 0.6, opacityMult: 0.35 }
    } as Record<ExhaustProfile, { lengthPoints: number; widthMult: number; opacityMult: number }>,
    TRAIL_WIDTH_PLAYER: 7.0,
    TRAIL_WIDTH_ENEMY: 5.0,
    TRAIL_MIN_SPEED: 45,
    TRAIL_STRIKE_WIDTH_MULT: 1.65,
    TRAIL_SPEED_WIDTH_BOOST: 0.45,
    TRAIL_BASE_OPACITY: 0.44,
    TRAIL_BOOST_OPACITY: 0.82,
    SPARK_POOL_SIZE: 96,
    SPARK_LIFETIME: 0.28,
    SLASH_ARC_DURATION: 0.19,
    SLASH_ARC_BASE_RADIUS: 22,
    ARC_LASH_DURATION: 0.15,
    ARC_LASH_SEGMENTS: 7,
    ARC_LASH_JITTER: 9,
    ARC_LASH_HEX: 0xc084fc,
    SHIELD_SHATTER_DURATION: 0.42,
    /** Destructible Cover shatter (core_mechanics.md Section 8.16.10); presentation only. */
    COVER_DEBRIS_DURATION: 1.1,
    COVER_DEBRIS_FADE_START: 0.6,
    /** Footprint area (world units squared) per debris chunk, clamped to the min/max counts. */
    COVER_DEBRIS_AREA_PER_CHUNK: 220,
    COVER_DEBRIS_MIN_CHUNKS: 8,
    COVER_DEBRIS_MAX_CHUNKS: 22,
    COVER_DEBRIS_MIN_SIZE: 5,
    COVER_DEBRIS_MAX_SIZE: 13,
    COVER_DEBRIS_OUTWARD_SPEED: [70, 190] as readonly [number, number],
    COVER_DEBRIS_UPWARD_SPEED: [90, 230] as readonly [number, number],
    COVER_DEBRIS_GRAVITY: 560,
    COVER_DEBRIS_FLOOR_BOUNCE: 0.3,
    COVER_DEBRIS_SPIN: 9,
    COVER_DEBRIS_EMISSIVE_INTENSITY: 0.35,
    COVER_SPARK_COUNT: 16,
    SHAKE_COVER_IMPULSE: 8,
    SHAKE_DECAY_RATE: 11,
    SHAKE_CRIT_IMPULSE: 9,
    SHAKE_RAM_IMPULSE: 12,
    SHAKE_EMP_IMPULSE: 14,
    SHAKE_KILL_IMPULSE: 7,
    MAX_SHAKE_OFFSET: 18,
    HIT_STOP_DURATION_SECONDS: 0.035,
    HIT_STOP_COOLDOWN_SECONDS: 0.25,
    GAMBIT_POP_DURATION: 0.95,
    MAX_GAMBIT_POPS: 4
  }
} as const;

/**
 * Maps catalog part ids to their visual identity (docs/game_design.md §9.1).
 * Why a lookup instead of new fields on the parts: saves persist part objects, so ids are
 * the stable key and old saves need no migration. Unknown ids fall back to the defaults.
 */
export const PART_VISUALS = {
  HULL_FINISH_BY_PART_ID: {
    'hull-scrap': 'scrap',
    'hull-carbon': 'carbon',
    'hull-durasteel': 'durasteel',
    'hull-tungsten': 'tungsten',
    'hull-neutronium': 'neutronium'
  } as Record<string, HullFinish>,
  DEFAULT_HULL_FINISH: 'scrap' as HullFinish,
  EXHAUST_BY_ENGINE_ID: {
    'eng-drifter': 'standard',
    'eng-hauler': 'heavy',
    'eng-screamer': 'overdrive',
    'eng-ghost': 'baffled'
  } as Record<string, ExhaustProfile>,
  DEFAULT_EXHAUST: 'standard' as ExhaustProfile,
  /** Blades whose accent parts stay dim: the plain starter edge, so upgrades visibly light up. */
  NON_GLOWING_BLADE_IDS: ['blade-edge'] as readonly string[]
} as const;
