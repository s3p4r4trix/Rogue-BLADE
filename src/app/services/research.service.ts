import { Injectable, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ensureSaveSchemaVersion } from '../data/hardware-inventory.data';
import { createDefaultResearchProjects } from '../data/research-projects.data';
import { ResearchProject } from '../models/research-model';
import { SAVE_KEYS, safeGetItem, safeRemoveItem, safeSetItem } from '../utils/storage.utils';
import { PlayerStore } from './player.store';
import { WorkshopStore } from './workshop.store';

@Injectable({ providedIn: 'root' })
export class ResearchService {
  private readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly platformId = inject(PLATFORM_ID);

  readonly projects = signal<ResearchProject[]>(this.loadProjects());
  readonly activeProjectId = signal<string | null>(this.loadActiveProjectId(this.projects()));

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

          if (newProgress >= 100 - 1e-6) {
            this.completeProject(project);
            return { ...project, progressPercent: 100, isCompleted: true, isStarted: false };
          }
          return { ...project, progressPercent: newProgress };
        }
        return project;
      })
    );

    const currentActive = this.projects().find((p) => p.id === activeId);
    if (!currentActive || currentActive.isCompleted) {
      this.activeProjectId.set(null);
    }
  }

  private completeProject(project: ResearchProject): void {
    if (project.unlockedComponentId) {
      this.workshopStore.unlockComponent(project.unlockedComponentId);
    }
    if (project.unlockedBayNumber !== undefined) {
      this.workshopStore.unlockDroneBay(project.unlockedBayNumber);
    }
  }

  private loadProjects(): ResearchProject[] {
    ensureSaveSchemaVersion();
    const savedData = safeGetItem(SAVE_KEYS.projects);
    if (savedData) {
      try {
        const parsed = JSON.parse(savedData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge progress onto canonical definitions so newly added M2 projects & metadata propagate cleanly
          const defaults = createDefaultResearchProjects();
          const savedById = new Map<string, ResearchProject>(parsed.map((p) => [p.id, p]));
          return defaults.map((def) => {
            const saved = savedById.get(def.id);
            if (!saved) return def;
            return {
              ...def,
              isCompleted: Boolean(saved.isCompleted),
              isStarted: Boolean(saved.isStarted),
              progressPercent: Number.isFinite(saved.progressPercent)
                ? Math.min(100, Math.max(0, saved.progressPercent))
                : 0
            };
          });
        }
      } catch {
        // Fall back to fresh tree
      }
    }
    return createDefaultResearchProjects();
  }

  private loadActiveProjectId(projects: ResearchProject[]): string | null {
    const savedId = safeGetItem(SAVE_KEYS.activeResearch);
    if (!savedId) return null;
    const match = projects.find((project) => project.id === savedId && !project.isCompleted);
    return match ? savedId : null;
  }
}
