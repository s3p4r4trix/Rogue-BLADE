import { ResearchProject } from '../models/research-model';

/**
 * Static definition of a Genesis Chamber research node without runtime progress flags.
 */
export type ResearchProjectDefinition = Omit<
  ResearchProject,
  'isCompleted' | 'isStarted' | 'progressPercent'
>;

/**
 * Canonical Genesis Chamber research catalog: 23 Tier I–III hardware blueprints
 * plus Milestone 2 Drone Bays 2–5 and Semi-AI modules (core_mechanics.md Section 6.5).
 */
export const DEFAULT_RESEARCH_PROJECT_DEFINITIONS: readonly ResearchProjectDefinition[] = [
  // ─── Tier I Unlocks (5s - 8s) ───
  {
    id: 'res-carbon',
    name: 'Carbon-Composite Layup',
    description: 'Lightweight salvaged airframe plating with higher armor.',
    category: 'ALLOY',
    costPolymer: 50,
    costScrap: 60,
    costCredits: 120,
    timeToCompleteSeconds: 5,
    unlockedComponentId: 'hull-carbon',
    prerequisites: []
  },
  {
    id: 'res-hauler',
    name: 'Hauler Mag-Lev Drive',
    description: 'Armored engine housing: +60 hull HP and +6 armor at the cost of speed.',
    category: 'COMPONENT',
    costPolymer: 45,
    costScrap: 75,
    costCredits: 130,
    timeToCompleteSeconds: 6,
    unlockedComponentId: 'eng-hauler',
    prerequisites: []
  },
  {
    id: 'res-ghost',
    name: 'Ghost Stealth Baffles',
    description: 'Silenced propulsion suppressing hostile radar lock range.',
    category: 'COMPONENT',
    costPolymer: 60,
    costScrap: 80,
    costCredits: 160,
    timeToCompleteSeconds: 7,
    unlockedComponentId: 'eng-ghost',
    prerequisites: []
  },
  {
    id: 'res-hammer',
    name: 'Hammer Kinetic Profile',
    description: 'Blunt-mass impact rim scaling with velocity and weight.',
    category: 'COMPONENT',
    costPolymer: 55,
    costScrap: 90,
    costCredits: 150,
    timeToCompleteSeconds: 6,
    unlockedComponentId: 'blade-hammer',
    prerequisites: []
  },
  {
    id: 'res-em-scanner',
    name: 'EM Field Scanner',
    description: 'Unlocks Enemy Shielded and Enemy Charging Gambit triggers.',
    category: 'UTILITY',
    costPolymer: 40,
    costScrap: 70,
    costCredits: 140,
    timeToCompleteSeconds: 5,
    unlockedComponentId: 'sens-em',
    prerequisites: []
  },
  {
    id: 'res-thermal',
    name: 'Thermal / Lidar Matrix',
    description: 'Unlocks Incoming Fire and Enemy Vulnerable triggers.',
    category: 'UTILITY',
    costPolymer: 50,
    costScrap: 85,
    costCredits: 160,
    timeToCompleteSeconds: 6,
    unlockedComponentId: 'sens-thermal',
    prerequisites: []
  },
  {
    id: 'res-form-disc',
    name: 'Disc Chassis Blueprint',
    description: 'Armored all-rounder: 1.3x armor at full speed and damage.',
    category: 'ALLOY',
    costPolymer: 45,
    costScrap: 65,
    costCredits: 130,
    timeToCompleteSeconds: 5,
    unlockedComponentId: 'form-disc',
    prerequisites: []
  },
  {
    id: 'res-form-dagger',
    name: 'Dagger Chassis Blueprint',
    description: 'High-speed, high-crit interceptor chassis (50% crit armor pierce) & Piercing Dash Gambit.',
    category: 'ALLOY',
    costPolymer: 55,
    costScrap: 75,
    costCredits: 150,
    timeToCompleteSeconds: 6,
    unlockedComponentId: 'form-dagger',
    prerequisites: []
  },
  {
    id: 'res-fusion',
    name: 'Fusion Reactor Core',
    description: '9/sec energy regeneration with a modest heat signature (-10 stealth).',
    category: 'COMPONENT',
    costPolymer: 70,
    costScrap: 100,
    costCredits: 200,
    timeToCompleteSeconds: 8,
    unlockedComponentId: 'react-fusion',
    prerequisites: []
  },

  // ─── Tier II Unlocks (10s - 12s) ───
  {
    id: 'res-durasteel',
    name: 'Durasteel Synthesis',
    description: 'Tier II industrial hull with 300 HP and 100 integrated shields.',
    category: 'ALLOY',
    costPolymer: 130,
    costScrap: 180,
    costCredits: 360,
    timeToCompleteSeconds: 10,
    unlockedComponentId: 'hull-durasteel',
    prerequisites: ['res-carbon']
  },
  {
    id: 'res-cortex',
    name: 'Cortex Logic Gates',
    description: '3 Gambit slots and faster processor evaluation cadence.',
    category: 'AI',
    costPolymer: 120,
    costScrap: 150,
    costCredits: 380,
    timeToCompleteSeconds: 10,
    unlockedComponentId: 'proc-cortex',
    prerequisites: ['res-em-scanner']
  },
  {
    id: 'res-vibro',
    name: 'Vibro-Blade Oscillators',
    description: 'High-crit slashing rim for tearing unarmored hostiles.',
    category: 'COMPONENT',
    costPolymer: 125,
    costScrap: 170,
    costCredits: 350,
    timeToCompleteSeconds: 10,
    unlockedComponentId: 'blade-vibro',
    prerequisites: ['res-hammer']
  },
  {
    id: 'res-voltiac',
    name: 'Voltiac Energy Cell',
    description: 'Triples onboard energy pool to 300 for heavy Gambit rotations.',
    category: 'COMPONENT',
    costPolymer: 140,
    costScrap: 160,
    costCredits: 400,
    timeToCompleteSeconds: 10,
    unlockedComponentId: 'cell-voltiac',
    prerequisites: ['res-fusion']
  },
  {
    id: 'res-terahertz',
    name: 'Terahertz Penetrator',
    description: 'Sees enemies through cover and unlocks Flank Exposed trigger.',
    category: 'UTILITY',
    costPolymer: 135,
    costScrap: 165,
    costCredits: 390,
    timeToCompleteSeconds: 11,
    unlockedComponentId: 'sens-terahertz',
    prerequisites: ['res-thermal']
  },
  {
    id: 'res-radar',
    name: 'Long-Range Radar Array',
    description: 'Extends target acquisition range across the full 800u arena and unlocks Ally Critical.',
    category: 'UTILITY',
    costPolymer: 110,
    costScrap: 150,
    costCredits: 340,
    timeToCompleteSeconds: 10,
    unlockedComponentId: 'sens-radar',
    prerequisites: ['res-thermal']
  },
  {
    id: 'res-form-sphere',
    name: 'Sphere Chassis Blueprint',
    description: 'Heavy 2.0x damage and 1.7x armor juggernaut frame.',
    category: 'ALLOY',
    costPolymer: 140,
    costScrap: 190,
    costCredits: 400,
    timeToCompleteSeconds: 11,
    unlockedComponentId: 'form-sphere',
    prerequisites: ['res-form-disc']
  },
  {
    id: 'res-form-ion',
    name: 'Ion-Edge Chassis Blueprint',
    description: 'Agile 1.1x speed and 1.2x crit geometric frame.',
    category: 'ALLOY',
    costPolymer: 130,
    costScrap: 160,
    costCredits: 380,
    timeToCompleteSeconds: 11,
    unlockedComponentId: 'form-ion',
    prerequisites: ['res-form-dagger']
  },
  {
    id: 'res-shielding',
    name: 'Scrap-Capacitor Shield',
    description: 'Active recharging energy barrier absorbing incoming fire.',
    category: 'SHIELD',
    costPolymer: 160,
    costScrap: 210,
    costCredits: 450,
    timeToCompleteSeconds: 12,
    unlockedComponentId: 'shield-basic',
    prerequisites: ['res-fusion']
  },

  // ─── Tier III Unlocks (15s) ───
  {
    id: 'res-neutronium',
    name: 'Neutronium-Cast Hull',
    description: 'Endgame 1500 HP fortress armor; pairs with Hauler/Sphere.',
    category: 'ALLOY',
    costPolymer: 360,
    costScrap: 450,
    costCredits: 1000,
    timeToCompleteSeconds: 15,
    unlockedComponentId: 'hull-neutronium',
    prerequisites: ['res-durasteel']
  },
  {
    id: 'res-omni',
    name: 'Omni-Node Quantum Core',
    description: '5 Gambit slots with ultra-fast 0.05s baseline reaction latency; draws 4 EU/s.',
    category: 'AI',
    costPolymer: 320,
    costScrap: 380,
    costCredits: 950,
    timeToCompleteSeconds: 15,
    unlockedComponentId: 'proc-omni',
    prerequisites: ['res-cortex']
  },
  {
    id: 'res-plasma',
    name: 'Plasma Energy Blade',
    description: '100 base damage Energy blade shredding Zenith shields (2.0x).',
    category: 'COMPONENT',
    costPolymer: 340,
    costScrap: 400,
    costCredits: 900,
    timeToCompleteSeconds: 15,
    unlockedComponentId: 'blade-energy',
    prerequisites: ['res-vibro']
  },
  {
    id: 'res-screamer',
    name: 'Screamer Overdrive Engine',
    description: 'Extreme 580 top speed and 920 acceleration racing thruster.',
    category: 'COMPONENT',
    costPolymer: 300,
    costScrap: 360,
    costCredits: 850,
    timeToCompleteSeconds: 15,
    unlockedComponentId: 'eng-screamer',
    prerequisites: ['res-ghost']
  },
  {
    id: 'res-antimatter',
    name: 'Antimatter Reactor',
    description: '18/sec energy regeneration with a bright heat signature (-25 stealth).',
    category: 'SHIELD',
    costPolymer: 380,
    costScrap: 420,
    costCredits: 1100,
    timeToCompleteSeconds: 15,
    unlockedComponentId: 'react-antimatter',
    prerequisites: ['res-shielding']
  },

  // ─── Milestone 2: Drone Bays 2–5 & Semi-AI Modules (core_mechanics.md Section 6.5) ───
  {
    id: 'res-bay-2',
    name: 'Drone Bay 2',
    description: 'Expands Workshop capacity to 2 active Shurikens with starter hardware.',
    category: 'SQUAD',
    costPolymer: 100,
    costScrap: 140,
    costCredits: 250,
    timeToCompleteSeconds: 8,
    unlockedBayNumber: 2,
    prerequisites: []
  },
  {
    id: 'res-bay-3',
    name: 'Drone Bay 3',
    description: 'Expands Workshop capacity to 3 active Shurikens with starter hardware.',
    category: 'SQUAD',
    costPolymer: 220,
    costScrap: 300,
    costCredits: 600,
    timeToCompleteSeconds: 12,
    unlockedBayNumber: 3,
    prerequisites: ['res-bay-2']
  },
  {
    id: 'res-bay-4',
    name: 'Drone Bay 4',
    description: 'Expands Workshop capacity to 4 active Shurikens with starter hardware.',
    category: 'SQUAD',
    costPolymer: 420,
    costScrap: 560,
    costCredits: 1100,
    timeToCompleteSeconds: 15,
    unlockedBayNumber: 4,
    prerequisites: ['res-bay-3']
  },
  {
    id: 'res-bay-5',
    name: 'Drone Bay 5',
    description: 'Expands Workshop capacity to the full 5-drone Swarm cap.',
    category: 'SQUAD',
    costPolymer: 750,
    costScrap: 950,
    costCredits: 2000,
    timeToCompleteSeconds: 20,
    unlockedBayNumber: 5,
    prerequisites: ['res-bay-4']
  },
  {
    id: 'res-semi-feral',
    name: 'Scrap-Code "Feral"',
    description: 'Enables the Swarm Leader role (0.85x latency mult, 70% IFF command accuracy).',
    category: 'AI',
    costPolymer: 60,
    costScrap: 90,
    costCredits: 180,
    timeToCompleteSeconds: 7,
    unlockedComponentId: 'semi-feral',
    prerequisites: ['res-bay-2']
  },
  {
    id: 'res-semi-guardian',
    name: 'Aegis "Guardian"',
    description: 'High-precision Swarm Leader AI (0.90x latency mult, 95% IFF command accuracy).',
    category: 'AI',
    costPolymer: 160,
    costScrap: 200,
    costCredits: 450,
    timeToCompleteSeconds: 12,
    unlockedComponentId: 'semi-guardian',
    prerequisites: ['res-semi-feral', 'res-cortex']
  }
];

/**
 * Instantiates a fresh Genesis Chamber research tree with all progress flags reset.
 */
export function createDefaultResearchProjects(): ResearchProject[] {
  return DEFAULT_RESEARCH_PROJECT_DEFINITIONS.map((definition) => ({
    ...definition,
    prerequisites: [...definition.prerequisites],
    isCompleted: false,
    isStarted: false,
    progressPercent: 0
  }));
}
