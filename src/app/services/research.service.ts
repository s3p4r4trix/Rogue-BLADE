import { Injectable, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ensureSaveSchemaVersion } from '../data/hardware-inventory.data';
import { ResearchProject } from '../models/research-model';
import { SAVE_KEYS, safeGetItem, safeRemoveItem, safeSetItem } from '../utils/storage.utils';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

/**
 * Builds the default Solo MVP reverse-engineering tree covering all 23 non-starter components
 * with fast MVP decode timers (5s to 15s).
 */
export function createDefaultResearchProjects(): ResearchProject[] {
  return [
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
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-hauler',
      name: 'Hauler Mag-Lev Drive',
      description: 'High-torque thrusters for heavier hull builds.',
      category: 'COMPONENT',
      costPolymer: 45,
      costScrap: 75,
      costCredits: 130,
      timeToCompleteSeconds: 6,
      unlockedComponentId: 'eng-hauler',
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-form-disc',
      name: 'Disc Chassis Blueprint',
      description: 'Balanced 1.0x armor and damage airframe geometry.',
      category: 'ALLOY',
      costPolymer: 45,
      costScrap: 65,
      costCredits: 130,
      timeToCompleteSeconds: 5,
      unlockedComponentId: 'form-disc',
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-form-dagger',
      name: 'Dagger Chassis Blueprint',
      description: 'High-speed, high-crit interceptor chassis.',
      category: 'ALLOY',
      costPolymer: 55,
      costScrap: 75,
      costCredits: 150,
      timeToCompleteSeconds: 6,
      unlockedComponentId: 'form-dagger',
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-fusion',
      name: 'Fusion Reactor Core',
      description: 'Mid-tier energy regeneration for active Gambit cycling.',
      category: 'COMPONENT',
      costPolymer: 70,
      costScrap: 100,
      costCredits: 200,
      timeToCompleteSeconds: 8,
      unlockedComponentId: 'react-fusion',
      prerequisites: [],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-carbon'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-em-scanner'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-hammer'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-fusion'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-thermal'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-radar',
      name: 'Long-Range Radar Array',
      description: 'Extends target acquisition range across the full 800u arena.',
      category: 'UTILITY',
      costPolymer: 110,
      costScrap: 150,
      costCredits: 340,
      timeToCompleteSeconds: 10,
      unlockedComponentId: 'sens-radar',
      prerequisites: ['res-thermal'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-form-disc'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-form-dagger'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-fusion'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-durasteel'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-omni',
      name: 'Omni-Node Quantum Core',
      description: '5 Gambit slots with ultra-fast 0.05s baseline reaction latency.',
      category: 'AI',
      costPolymer: 320,
      costScrap: 380,
      costCredits: 950,
      timeToCompleteSeconds: 15,
      unlockedComponentId: 'proc-omni',
      prerequisites: ['res-cortex'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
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
      prerequisites: ['res-vibro'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-screamer',
      name: 'Screamer Overdrive Engine',
      description: 'Extreme 500 top speed and 750 acceleration racing thruster.',
      category: 'COMPONENT',
      costPolymer: 300,
      costScrap: 360,
      costCredits: 850,
      timeToCompleteSeconds: 15,
      unlockedComponentId: 'eng-screamer',
      prerequisites: ['res-ghost'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    },
    {
      id: 'res-antimatter',
      name: 'Antimatter Reactor',
      description: '12/sec energy regeneration supporting Energy Blades & Shield Flare.',
      category: 'SHIELD',
      costPolymer: 380,
      costScrap: 420,
      costCredits: 1100,
      timeToCompleteSeconds: 15,
      unlockedComponentId: 'react-antimatter',
      prerequisites: ['res-shielding'],
      isCompleted: false,
      isStarted: false,
      progressPercent: 0
    }
  ];
}

@Injectable({ providedIn: 'root' })
export class ResearchService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly platformId = inject(PLATFORM_ID);

  readonly projects = signal<ResearchProject[]>(this.loadProjects());
  readonly activeProjectId = signal<string | null>(safeGetItem(SAVE_KEYS.activeResearch));

  constructor() {
    effect(() => {
      safeSetItem(SAVE_KEYS.projects, JSON.stringify(this.projects()));
      const activeId = this.activeProjectId();
      if (activeId) {
        safeSetItem(SAVE_KEYS.activeResearch, activeId);
      } else {
        safeRemoveItem(SAVE_KEYS.activeResearch);
      }
    });

    if (isPlatformBrowser(this.platformId)) {
      setInterval(() => {
        this.tick();
      }, 1000);
    }
  }

  /**
   * Checks if all prerequisite projects for a research node are completed.
   */
  public arePrerequisitesMet(project: ResearchProject): boolean {
    if (project.prerequisites.length === 0) return true;
    const allProjects = this.projects();
    return project.prerequisites.every(
      (preId) => allProjects.find((candidate) => candidate.id === preId)?.isCompleted
    );
  }

  /**
   * Initiates research if prerequisites are met, idle, and resources are sufficient.
   */
  public startResearch(projectId: string): void {
    const project = this.projects().find((proj) => proj.id === projectId);
    if (!project || project.isCompleted || this.activeProjectId()) return;
    if (!this.arePrerequisitesMet(project)) return;

    const playerResources = this.playerStore.resources();
    if (
      playerResources.polymer >= project.costPolymer &&
      playerResources.scrap >= project.costScrap &&
      playerResources.credits >= project.costCredits
    ) {
      this.playerStore.addResources({
        polymer: -project.costPolymer,
        scrap: -project.costScrap,
        credits: -project.costCredits
      });

      this.projects.update((list) =>
        list.map((proj) => (proj.id === projectId ? { ...proj, isStarted: true } : proj))
      );
      this.activeProjectId.set(projectId);
    }
  }

  /**
   * Resets all Genesis Chamber research projects to initial locked state.
   */
  public resetProjects(): void {
    this.activeProjectId.set(null);
    this.projects.set(createDefaultResearchProjects());
  }

  private tick(): void {
    const activeId = this.activeProjectId();
    if (!activeId) return;

    this.projects.update((list) =>
      list.map((project) => {
        if (project.id === activeId && !project.isCompleted) {
          const increment = 100 / project.timeToCompleteSeconds;
          const newProgress = Math.min(100, project.progressPercent + increment);

          if (newProgress >= 100) {
            this.completeProject(project);
            return { ...project, progressPercent: 100, isCompleted: true, isStarted: false };
          }
          return { ...project, progressPercent: newProgress };
        }
        return project;
      })
    );

    const currentActive = this.projects().find((p) => p.id === activeId);
    if (currentActive?.isCompleted) {
      this.activeProjectId.set(null);
    }
  }

  private completeProject(project: ResearchProject): void {
    if (project.unlockedComponentId) {
      this.workshopStore.unlockComponent(project.unlockedComponentId);
    }
  }

  private loadProjects(): ResearchProject[] {
    ensureSaveSchemaVersion();
    const savedData = safeGetItem(SAVE_KEYS.projects);
    if (savedData) {
      try {
        const parsed = JSON.parse(savedData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge with defaults so newly added MVP projects appear even on existing mvp-1 saves
          const defaults = createDefaultResearchProjects();
          const savedById = new Map<string, ResearchProject>(parsed.map((p) => [p.id, p]));
          return defaults.map((def) => savedById.get(def.id) ?? def);
        }
      } catch {
        // Fall back to fresh tree
      }
    }
    return createDefaultResearchProjects();
  }
}
