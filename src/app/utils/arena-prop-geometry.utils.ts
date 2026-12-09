import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { AABB } from '../models/combat-model';
import { ThreeModule } from './three-loader.utils';
import type * as THREE from 'three';

/** BODY parts are solid beveled hull; ACCENT parts are emissive trim (strips, bands, emitters). */
export type ArenaPropPartRole = 'BODY' | 'ACCENT';

/**
 * One box of a compound prop in simulation space: `x`/`y` footprint corner, `width` along x,
 * `depth` along y, and vertical extent `[baseHeight, baseHeight + height]`.
 */
export interface ArenaPropPart {
  role: ArenaPropPartRole;
  x: number;
  y: number;
  width: number;
  depth: number;
  baseHeight: number;
  height: number;
  beveled: boolean;
}

/**
 * Splits an obstacle into the boxes that make up its compound prop. Every part stays inside the
 * obstacle's AABB footprint and below its zHeight (core_mechanics.md Section 8.16), so what the
 * player sees always matches what blocks movement and LOS.
 */
export function getArenaPropParts(obstacle: AABB): ArenaPropPart[] {
  switch (obstacle.propKind) {
    case 'ZENITH_PYLON':
      return getPylonParts(obstacle);
    case 'INDUSTRIAL_CRATE':
      return getCrateParts(obstacle);
    case 'RUINED_PILLAR':
      return getPillarParts(obstacle);
    case 'WRECKED_VEHICLE':
      return getVehicleParts(obstacle);
    case 'SERVER_RACK':
      return getServerRackParts(obstacle);
    case 'BARRIER_FENCE':
      return getFenceParts(obstacle);
    default:
      return [part('BODY', obstacle.x, obstacle.y, obstacle.width, obstacle.height, 0, obstacle.zHeight, false)];
  }
}

/**
 * Builds a box whose edges are chamfered by `bevel` yet whose bounds are exactly
 * `width x height x depth`, centered on x/z with its base at y = 0. ExtrudeGeometry grows the
 * shape by bevelSize and the depth by bevelThickness on both ends, so both are pre-shrunk.
 */
export function createBeveledBoxGeometry(
  three: ThreeModule,
  width: number,
  depth: number,
  height: number,
  bevel: number
): THREE.BufferGeometry {
  const safeBevel = Math.min(bevel, width / 4, depth / 4, height / 4);
  const innerWidth = width - safeBevel * 2;
  const innerDepth = depth - safeBevel * 2;
  const shape = new three.Shape();
  shape.moveTo(-innerWidth / 2, -innerDepth / 2);
  shape.lineTo(innerWidth / 2, -innerDepth / 2);
  shape.lineTo(innerWidth / 2, innerDepth / 2);
  shape.lineTo(-innerWidth / 2, innerDepth / 2);
  shape.closePath();

  const geometry = new three.ExtrudeGeometry(shape, {
    depth: height - safeBevel * 2,
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 1,
    curveSegments: 1
  });
  geometry.translate(0, 0, safeBevel);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Tall emitter column: inset hull, a glowing strip on each face, and a lit emitter crown. */
function getPylonParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const inset = cfg.ACCENT_THICKNESS;
  const bodyHeight = obstacle.zHeight - cfg.PYLON_EMITTER_HEIGHT;
  const stripBase = cfg.PYLON_STRIP_MARGIN;
  const stripHeight = Math.max(0, bodyHeight - cfg.PYLON_STRIP_MARGIN * 2);
  const centerX = obstacle.x + obstacle.width / 2;
  const centerY = obstacle.y + obstacle.height / 2;
  const halfStrip = cfg.PYLON_STRIP_WIDTH / 2;
  const right = obstacle.x + obstacle.width;
  const bottom = obstacle.y + obstacle.height;
  const emitterInsetX = obstacle.width * cfg.PYLON_EMITTER_INSET_RATIO;
  const emitterInsetY = obstacle.height * cfg.PYLON_EMITTER_INSET_RATIO;

  return [
    part('BODY', obstacle.x + inset, obstacle.y + inset, obstacle.width - inset * 2, obstacle.height - inset * 2, 0, bodyHeight, true),
    part('ACCENT', centerX - halfStrip, obstacle.y, cfg.PYLON_STRIP_WIDTH, inset, stripBase, stripHeight, false),
    part('ACCENT', centerX - halfStrip, bottom - inset, cfg.PYLON_STRIP_WIDTH, inset, stripBase, stripHeight, false),
    part('ACCENT', obstacle.x, centerY - halfStrip, inset, cfg.PYLON_STRIP_WIDTH, stripBase, stripHeight, false),
    part('ACCENT', right - inset, centerY - halfStrip, inset, cfg.PYLON_STRIP_WIDTH, stripBase, stripHeight, false),
    part(
      'ACCENT',
      obstacle.x + emitterInsetX,
      obstacle.y + emitterInsetY,
      obstacle.width - emitterInsetX * 2,
      obstacle.height - emitterInsetY * 2,
      bodyHeight,
      cfg.PYLON_EMITTER_HEIGHT,
      false
    )
  ];
}

/**
 * Row of stacked crate modules along the long axis, alternating full and short heights, each
 * wrapped in a hazard band. Splitting long walls into modules reads as scattered cargo, not a slab.
 */
function getCrateParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const alongX = obstacle.width >= obstacle.height;
  const length = alongX ? obstacle.width : obstacle.height;
  const moduleCount = Math.max(1, Math.round(length / cfg.CRATE_MODULE_LENGTH));
  const moduleLength = (length - cfg.CRATE_MODULE_GAP * (moduleCount - 1)) / moduleCount;
  const inset = cfg.ACCENT_THICKNESS;
  const parts: ArenaPropPart[] = [];

  for (let moduleIndex = 0; moduleIndex < moduleCount; moduleIndex++) {
    const offset = moduleIndex * (moduleLength + cfg.CRATE_MODULE_GAP);
    const moduleX = alongX ? obstacle.x + offset : obstacle.x;
    const moduleY = alongX ? obstacle.y : obstacle.y + offset;
    const moduleWidth = alongX ? moduleLength : obstacle.width;
    const moduleDepth = alongX ? obstacle.height : moduleLength;
    const moduleHeight = moduleIndex % 2 === 0 ? obstacle.zHeight : obstacle.zHeight * cfg.CRATE_SHORT_HEIGHT_RATIO;

    parts.push(
      part('BODY', moduleX + inset, moduleY + inset, moduleWidth - inset * 2, moduleDepth - inset * 2, 0, moduleHeight, true),
      part(
        'ACCENT',
        moduleX,
        moduleY,
        moduleWidth,
        moduleDepth,
        moduleHeight * cfg.CRATE_BAND_HEIGHT_RATIO,
        cfg.CRATE_BAND_HEIGHT,
        false
      )
    );
  }
  return parts;
}

/**
 * Broken column: a wide base block, a glowing exposed-rebar scar line, and a narrower snapped
 * top fragment. The fragment stands on the corner facing the arena center, so mirrored twins
 * break as mirror images and every pillar leans into the fight, with no randomness in the renderer.
 */
function getPillarParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const arenaCenter = COMBAT_CONFIG.ARENA_SIZE / 2;
  const baseHeight = obstacle.zHeight * cfg.PILLAR_BASE_HEIGHT_RATIO;
  const fragmentWidth = obstacle.width * cfg.PILLAR_TOP_FOOTPRINT_RATIO;
  const fragmentDepth = obstacle.height * cfg.PILLAR_TOP_FOOTPRINT_RATIO;
  const facesRight = obstacle.x + obstacle.width / 2 < arenaCenter;
  const facesDown = obstacle.y + obstacle.height / 2 < arenaCenter;
  const fragmentX = facesRight ? obstacle.x + obstacle.width - fragmentWidth : obstacle.x;
  const fragmentY = facesDown ? obstacle.y + obstacle.height - fragmentDepth : obstacle.y;

  return [
    part('BODY', obstacle.x, obstacle.y, obstacle.width, obstacle.height, 0, baseHeight, true),
    part('ACCENT', obstacle.x, obstacle.y, obstacle.width, obstacle.height, baseHeight, cfg.PILLAR_SCAR_HEIGHT, false),
    part(
      'BODY',
      fragmentX,
      fragmentY,
      fragmentWidth,
      fragmentDepth,
      baseHeight + cfg.PILLAR_SCAR_HEIGHT,
      obstacle.zHeight - baseHeight - cfg.PILLAR_SCAR_HEIGHT,
      true
    )
  ];
}

/**
 * Places a part in the obstacle's long/short frame. Vehicles, racks, and fences are oriented by
 * their long axis, so describing them in that frame keeps one recipe valid for both orientations.
 */
function axisPart(
  obstacle: AABB,
  role: ArenaPropPartRole,
  longStart: number,
  longLength: number,
  shortStart: number,
  shortLength: number,
  baseHeight: number,
  height: number,
  beveled: boolean
): ArenaPropPart {
  const alongX = obstacle.width >= obstacle.height;
  return alongX
    ? part(role, obstacle.x + longStart, obstacle.y + shortStart, longLength, shortLength, baseHeight, height, beveled)
    : part(role, obstacle.x + shortStart, obstacle.y + longStart, shortLength, longLength, baseHeight, height, beveled);
}

/** Long and short footprint extents, independent of orientation. */
function getAxisExtents(obstacle: AABB): { long: number; short: number } {
  return {
    long: Math.max(obstacle.width, obstacle.height),
    short: Math.min(obstacle.width, obstacle.height)
  };
}

/**
 * Burned-out transport: a low chassis, a cabin set back along the long axis, and a glowing
 * headlight strip on the front face. The low silhouette reads as cover you hide behind, not a wall.
 */
function getVehicleParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const { long, short } = getAxisExtents(obstacle);
  const inset = cfg.ACCENT_THICKNESS;
  const chassisHeight = obstacle.zHeight * cfg.VEHICLE_CHASSIS_HEIGHT_RATIO;
  const cabinStart = long * cfg.VEHICLE_CABIN_START_RATIO;
  const cabinLength = long * (cfg.VEHICLE_CABIN_END_RATIO - cfg.VEHICLE_CABIN_START_RATIO);
  const cabinInset = short * cfg.VEHICLE_CABIN_INSET_RATIO;
  const lightWidth = short * cfg.VEHICLE_LIGHT_WIDTH_RATIO;

  return [
    axisPart(obstacle, 'BODY', inset, long - inset * 2, inset, short - inset * 2, 0, chassisHeight, true),
    axisPart(
      obstacle,
      'BODY',
      cabinStart,
      cabinLength,
      cabinInset,
      short - cabinInset * 2,
      chassisHeight,
      obstacle.zHeight - chassisHeight,
      true
    ),
    axisPart(
      obstacle,
      'ACCENT',
      long - inset,
      inset,
      (short - lightWidth) / 2,
      lightWidth,
      obstacle.zHeight * cfg.VEHICLE_LIGHT_HEIGHT_RATIO,
      cfg.VEHICLE_LIGHT_HEIGHT,
      false
    )
  ];
}

/**
 * Tall data cabinet: an inset hull with rows of LED strips on both long faces. The evenly spaced
 * lit rows make racks readable as machinery even from the top-down camera.
 */
function getServerRackParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const { long, short } = getAxisExtents(obstacle);
  const inset = cfg.ACCENT_THICKNESS;
  const ledLength = long * cfg.RACK_LED_WIDTH_RATIO;
  const ledStart = (long - ledLength) / 2;
  const rowCount = Math.max(1, Math.floor((obstacle.zHeight - cfg.RACK_LED_MARGIN * 2) / cfg.RACK_LED_ROW_SPACING));
  const parts: ArenaPropPart[] = [
    axisPart(obstacle, 'BODY', inset, long - inset * 2, inset, short - inset * 2, 0, obstacle.zHeight, true)
  ];

  for (let row = 0; row < rowCount; row++) {
    const rowHeight = cfg.RACK_LED_MARGIN + row * cfg.RACK_LED_ROW_SPACING;
    for (const shortStart of [0, short - inset]) {
      parts.push(
        axisPart(obstacle, 'ACCENT', ledStart, ledLength, shortStart, inset, rowHeight, cfg.RACK_LED_HEIGHT, false)
      );
    }
  }
  return parts;
}

/**
 * Riot barrier: posts at even spacing, a solid panel between them, and a hazard rail on top. The
 * panel is solid on purpose because the fence blocks LOS; a see-through fence would mislead.
 */
function getFenceParts(obstacle: AABB): ArenaPropPart[] {
  const cfg = ARENA_3D_CONFIG.PROPS;
  const { long, short } = getAxisExtents(obstacle);
  const postCount = Math.max(2, Math.round(long / cfg.FENCE_POST_SPACING) + 1);
  const postStep = (long - cfg.FENCE_POST_LENGTH) / (postCount - 1);
  const panelInset = short * cfg.FENCE_PANEL_INSET_RATIO;
  const parts: ArenaPropPart[] = [
    axisPart(
      obstacle,
      'BODY',
      0,
      long,
      panelInset,
      short - panelInset * 2,
      0,
      obstacle.zHeight * cfg.FENCE_PANEL_HEIGHT_RATIO,
      false
    ),
    axisPart(
      obstacle,
      'ACCENT',
      0,
      long,
      panelInset,
      short - panelInset * 2,
      obstacle.zHeight - cfg.FENCE_RAIL_HEIGHT,
      cfg.FENCE_RAIL_HEIGHT,
      false
    )
  ];
  for (let post = 0; post < postCount; post++) {
    parts.push(
      axisPart(obstacle, 'BODY', post * postStep, cfg.FENCE_POST_LENGTH, 0, short, 0, obstacle.zHeight - cfg.FENCE_RAIL_HEIGHT, true)
    );
  }
  return parts;
}

function part(
  role: ArenaPropPartRole,
  x: number,
  y: number,
  width: number,
  depth: number,
  baseHeight: number,
  height: number,
  beveled: boolean
): ArenaPropPart {
  return { role, x, y, width, depth, baseHeight, height, beveled };
}
