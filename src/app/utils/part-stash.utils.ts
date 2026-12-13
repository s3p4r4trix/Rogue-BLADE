import { ECONOMY_CONFIG } from '../constants/economy-config';
import { HARDWARE_PART_IDS, isStarterPart } from '../data/hardware-inventory.data';
import { DEFAULT_RESEARCH_PROJECT_DEFINITIONS } from '../data/research-projects.data';
import { ResourceCost } from '../models/player-model';

/** Zenith Data price of each part's research blueprint, the base of its fabrication price. */
const BLUEPRINT_ZENITH_DATA: ReadonlyMap<string, number> = new Map(
  DEFAULT_RESEARCH_PROJECT_DEFINITIONS.filter(
    (project) => !!project.unlockedComponentId && HARDWARE_PART_IDS.has(project.unlockedComponentId)
  ).map((project) => [project.unlockedComponentId as string, project.cost.zenithData ?? 0])
);

/**
 * Run-bound price of one copy of a part, or null for starter parts and parts with no blueprint.
 * `FABRICATION_CREDITS_PER_ZD * blueprintZenithData` Credits and `FABRICATION_SCRAP_PER_ZD * ...` Scrap.
 */
export function getPartFabricationCost(componentId: string): ResourceCost | null {
  if (isStarterPart(componentId)) return null;
  const blueprintZenithData = BLUEPRINT_ZENITH_DATA.get(componentId);
  if (!blueprintZenithData || blueprintZenithData <= 0) return null;
  return {
    credits: ECONOMY_CONFIG.FABRICATION_CREDITS_PER_ZD * blueprintZenithData,
    scrap: ECONOMY_CONFIG.FABRICATION_SCRAP_PER_ZD * blueprintZenithData
  };
}
