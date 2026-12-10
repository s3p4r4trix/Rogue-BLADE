import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CyberOption, Shuriken, SquadRole } from '../models/hardware-model';
import { PartFabricationService } from '../services/part-fabrication.service';
import { PlayerStore } from '../services/player.store';
import { WorkshopStore } from '../services/workshop.store';
import { formatCostShort } from '../utils/economy.utils';
import { countLinkedSlaves, getBayNumber, getEligibleMasters } from '../utils/squad-link.utils';
import { SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';

interface BaySlotView {
  bayNumber: number;
  shuriken: Shuriken | null;
  /** Bay is permanently unlocked (it may still be empty after a wipe). */
  isUnlocked: boolean;
  isActive: boolean;
}

/**
 * Drone picker (one tab per bay) shared by the Workshop and Gambits rooms. The Workshop also
 * shows squad setup (AI module + Solo/Leader/Follower role); Gambits hides it because role and AI
 * are hardware decisions, and showing the same panel in two rooms made it unclear where to
 * change them.
 */
@Component({
  selector: 'app-squad-bay-controls',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section data-testid="squad-bay-controls"
             aria-label="Choose a drone"
             class="substrata-panel border border-[rgb(var(--sx-accent)/0.35)] p-3 sm:p-4 space-y-3">
      <!-- Drone picker: one tab per bay -->
      <div class="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible sm:mx-0 sm:px-0 sm:pb-0">
        @for (bay of bays(); track bay.bayNumber) {
          <button type="button"
                  [attr.data-testid]="'bay-tab-' + bay.bayNumber"
                  [attr.aria-pressed]="bay.isActive"
                  [disabled]="!bay.shuriken"
                  [title]="bay.shuriken
                    ? bay.shuriken.name
                    : bay.isUnlocked
                      ? 'Bay ' + bay.bayNumber + ' is empty. Fabricate its drone in Research.'
                      : 'Bay ' + bay.bayNumber + ' is locked. Unlock it in Research.'"
                  (click)="selectBay(bay.shuriken)"
                  class="sx-btn min-h-[52px] min-w-[7.5rem] sm:min-w-0 shrink-0 sm:shrink px-1.5 py-1.5 border flex flex-col items-center justify-center gap-0.5 disabled:cursor-not-allowed"
                  [ngClass]="bay.shuriken
                    ? bay.isActive
                      ? 'bg-[rgb(var(--sx-accent)/0.22)] border-[rgb(var(--sx-accent))] text-white shadow-[inset_0_-2px_0_rgb(var(--sx-accent))]'
                      : 'bg-black/60 border-[rgb(var(--sx-accent)/0.35)] text-slate-100 hover:border-[rgb(var(--sx-accent)/0.85)]'
                    : 'bg-black/30 border-slate-800 text-slate-500'">
            <span class="text-xs text-slate-400">Bay {{ bay.bayNumber }}</span>
            @if (bay.shuriken; as drone) {
              <span class="text-sm font-semibold truncate w-full text-center">{{ drone.name }}</span>
            } @else {
              <span class="text-sm truncate w-full text-center">{{ bay.isUnlocked ? 'Empty' : 'Locked' }}</span>
            }
          </button>
        }
      </div>

      @if (hasEmptyBays()) {
        <p class="text-sm text-slate-400">
          Empty bays?
          <a routerLink="/genesis" data-testid="bay-fabricate-link" class="text-teal-300 underline hover:text-teal-200">Fabricate drones in Research</a>.
        </p>
      } @else if (hasLockedBays()) {
        <p class="text-sm text-slate-400">
          Need more drones?
          <a routerLink="/genesis" data-testid="bay-unlock-link" class="text-teal-300 underline hover:text-teal-200">Unlock bays in Research</a>.
        </p>
      }

      @if (showSquadSetup()) {
        @if (activeShuriken(); as active) {
          <!-- Phones: squad setup collapses to one summary line so the 3D preview and parts come first -->
          <button type="button"
                  data-testid="squad-setup-toggle"
                  [attr.aria-expanded]="squadSetupOpen()"
                  aria-controls="squad-setup-panel"
                  (click)="squadSetupOpen.update((isOpen) => !isOpen)"
                  class="md:hidden w-full min-h-[44px] pt-3 border-t border-white/10 flex items-center justify-between gap-3 text-left">
            <span class="min-w-0">
              <span class="sx-label block text-cyan-300/90">Squad setup</span>
              <span data-testid="squad-setup-summary" class="block text-sm text-white truncate">{{ squadSetupSummary() }}</span>
            </span>
            <svg viewBox="0 0 12 12" aria-hidden="true"
                 class="w-3 h-3 shrink-0 text-cyan-300 transition-transform duration-150"
                 [class.rotate-180]="squadSetupOpen()" fill="currentColor">
              <path d="M1 4l5 5 5-5z" />
            </svg>
          </button>

          <div id="squad-setup-panel"
               class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 md:border-t border-white/10"
               [ngClass]="{ 'max-md:hidden': !squadSetupOpen() }">
            <!-- AI module -->
            <div class="space-y-1.5">
              <label for="semi-ai-select" class="sx-label block text-cyan-300/90">AI module</label>
              <select id="semi-ai-select"
                      data-testid="semi-ai-select"
                      class="cyber-native-select text-cyan-100"
                      [value]="active.semiAI?.id || ''"
                      (change)="onSemiAiChange(active.id, $event)">
                @for (opt of semiAiOptions(); track opt.value) {
                  <option [value]="opt.value" [disabled]="!!opt.disabled" [selected]="opt.value === (active.semiAI?.id || '')">
                    {{ opt.label }}
                  </option>
                }
              </select>
              <p class="text-xs text-slate-400">An AI module lets this drone lead other drones as a Leader.</p>
            </div>

            <!-- Squad role -->
            <div class="space-y-1.5">
              <div id="squad-role-label" class="sx-label text-cyan-300/90">Squad role</div>
              <div role="group" aria-labelledby="squad-role-label" class="grid grid-cols-3 gap-1.5">
                @for (role of roleOptions(); track role.role) {
                  <button type="button"
                          [attr.data-testid]="'link-' + role.role.toLowerCase()"
                          [attr.aria-pressed]="active.coordinationMode === role.role"
                          [disabled]="!role.enabled"
                          [title]="role.hint"
                          (click)="setRole(active.id, role.role)"
                          class="sx-btn min-h-[44px] border text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                          [ngClass]="active.coordinationMode === role.role
                            ? 'bg-cyan-400 text-black border-cyan-300'
                            : 'bg-black/60 border-cyan-900/60 text-cyan-100 hover:border-cyan-500'">
                    {{ role.label }}
                  </button>
                }
              </div>

              @if (active.coordinationMode === 'SLAVE' && eligibleMasters().length > 1) {
                <label for="master-select" class="sx-label block text-cyan-300/90 pt-1">Follows</label>
                <select id="master-select"
                        data-testid="master-select"
                        class="cyber-native-select text-cyan-100"
                        [value]="active.masterId || ''"
                        (change)="onMasterSelect(active.id, $event)">
                  @for (master of eligibleMasters(); track master.id) {
                    <option [value]="master.id" [selected]="master.id === active.masterId">{{ master.name }}</option>
                  }
                </select>
              }

              <p data-testid="link-status" role="status" aria-live="polite" class="text-xs text-slate-400">{{ linkStatusText() }}</p>
            </div>
          </div>
        }
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SquadBayControls {
  private readonly workshopStore = inject(WorkshopStore);
  private readonly partFabrication = inject(PartFabricationService);
  private readonly playerStore = inject(PlayerStore);

  /** Show the AI module and squad role controls under the drone tabs. */
  readonly showSquadSetup = input(true);

  readonly activeShuriken = this.workshopStore.activeShuriken;

  readonly bays = computed<BaySlotView[]>(() => {
    const fleet = this.workshopStore.availableShurikens();
    const activeId = this.activeShuriken()?.id;
    const unlockedBayCount = this.workshopStore.unlockedBayCount();
    const byBay = new Map<number, Shuriken>();
    fleet.forEach((shuriken, index) => {
      byBay.set(getBayNumber(shuriken.id, index), shuriken);
    });

    const slots: BaySlotView[] = [];
    for (let bayNumber = 1; bayNumber <= COMBAT_CONFIG.SWARM.MAX_DRONE_BAYS; bayNumber++) {
      const shuriken = byBay.get(bayNumber) ?? null;
      slots.push({
        bayNumber,
        shuriken,
        isUnlocked: bayNumber <= unlockedBayCount,
        isActive: !!shuriken && shuriken.id === activeId
      });
    }
    return slots;
  });

  readonly hasLockedBays = computed(() => this.bays().some((bay) => !bay.isUnlocked));

  /** Unlocked bays left empty by a wipe; points the player at fabrication instead of research. */
  readonly hasEmptyBays = computed(() => this.bays().some((bay) => bay.isUnlocked && !bay.shuriken));

  readonly activeBayNumber = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    const active = this.activeShuriken();
    if (!active) return 1;
    const index = fleet.findIndex((drone) => drone.id === active.id);
    return getBayNumber(active.id, index >= 0 ? index : 0);
  });

  readonly semiAiOptions = computed<CyberOption[]>(() => {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    const equippedId = this.activeShuriken()?.semiAI?.id;
    const stash = this.workshopStore.partStash();
    const resources = this.playerStore.resources();
    const unlockedSemiAIs = HARDWARE_INVENTORY.semiAIs
      .filter((ai) => unlockedIds.includes(ai.id) || ai.id === equippedId)
      .map((ai) => {
        // Section 6.8.4: a copy comes from the Part Stash, or is fabricated on the spot for its price.
        const cost = this.partFabrication.getCost(ai.id);
        const note = ai.id === equippedId ? '' : (stash[ai.id] ?? 0) > 0
          ? ` · in stash ×${stash[ai.id]}`
          : cost ? ` · fabricate ${formatCostShort(cost)}` : '';
        const unaffordable = ai.id !== equippedId && (stash[ai.id] ?? 0) === 0 && !!cost
          && ((cost.credits ?? 0) > resources.credits || (cost.scrap ?? 0) > resources.scrap);
        return {
          value: ai.id,
          label: `${ai.name} (${ai.iffAccuracy}% command accuracy)${note}`,
          disabled: unaffordable
        };
      });
    return [{ value: '', label: 'None (no AI)' }, ...unlockedSemiAIs];
  });

  /**
   * Bay + role as one string. WHY a separate computed: computed signals only notify when their
   * value changes, so renames and part swaps (which replace the drone object) leave this key
   * untouched and do not reset the phone squad-setup panel below.
   */
  private readonly bayAndRoleKey = computed(
    () => `${this.activeShuriken()?.id ?? ''}|${this.activeShuriken()?.coordinationMode ?? 'SOLO'}`,
  );

  /**
   * Whether squad setup is expanded on phones (desktop always shows it). WHY: on a 375px screen
   * the AI module and role controls pushed the 3D preview and parts below the fold, yet most
   * drones are Solo. It starts open only when the drone already leads or follows, so a squad
   * link is never hidden, and it resets on bay or role change.
   */
  readonly squadSetupOpen = linkedSignal<string, boolean>({
    source: this.bayAndRoleKey,
    computation: (bayAndRole) => !bayAndRole.endsWith('|SOLO'),
  });

  /** One-line phone summary of the collapsed squad setup, e.g. "Solo · No AI module". */
  readonly squadSetupSummary = computed(() => {
    const active = this.activeShuriken();
    if (!active) return '';
    return `${SQUAD_ROLE_SHORT_LABEL[active.coordinationMode]} · ${active.semiAI?.name ?? 'No AI module'}`;
  });

  readonly eligibleMasters = computed(() => {
    const active = this.activeShuriken();
    if (!active) return [];
    return getEligibleMasters(this.workshopStore.availableShurikens(), active.id);
  });

  /**
   * Role buttons with the reason a role is unavailable. WHY: disabled Master/Slave buttons used
   * to give no hint; the reason now shows as the button tooltip and in the status line.
   */
  readonly roleOptions = computed(() => {
    const active = this.activeShuriken();
    const hasAi = !!active?.semiAI;
    const hasMaster = this.eligibleMasters().length > 0;
    return [
      { role: 'SOLO' as SquadRole, label: SQUAD_ROLE_SHORT_LABEL.SOLO, enabled: true, hint: 'Fights on its own' },
      {
        role: 'MASTER' as SquadRole,
        label: SQUAD_ROLE_SHORT_LABEL.MASTER,
        enabled: hasAi,
        hint: hasAi ? 'Leads linked Follower drones' : 'Needs an AI module',
      },
      {
        role: 'SLAVE' as SquadRole,
        label: SQUAD_ROLE_SHORT_LABEL.SLAVE,
        enabled: hasMaster,
        hint: hasMaster ? 'Follows a Leader drone' : 'Needs another drone set to Leader',
      },
    ];
  });

  readonly linkStatusText = computed(() => {
    const active = this.activeShuriken();
    const fleet = this.workshopStore.availableShurikens();
    if (!active) return 'Fights on its own.';
    if (active.coordinationMode === 'MASTER') {
      const linked = countLinkedSlaves(fleet, active.id);
      return `Leading ${linked} of up to ${COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER} Follower drones.`;
    }
    if (active.coordinationMode === 'SLAVE') {
      const masterName = fleet.find((d) => d.id === active.masterId)?.name || 'no one';
      return `Follows ${masterName}.`;
    }
    return active.semiAI
      ? 'Fights on its own. Set to Leader to lead other drones.'
      : 'Fights on its own. Equip an AI module to lead other drones.';
  });

  /** Switches WorkshopStore's active drone bay when clicking an unlocked bay tab. */
  selectBay(shuriken: Shuriken | null): void {
    if (shuriken) {
      this.workshopStore.setActiveShuriken(shuriken.id);
    }
  }

  /** Equips or unequips a Semi-AI module, relying on WorkshopStore to auto-demote MASTERs cleanly. */
  onSemiAiChange(shurikenId: string, event: Event): void {
    const componentId = (event.target as HTMLSelectElement).value;
    if (!componentId) {
      this.workshopStore.equipPart(shurikenId, 'semiAI', null);
      return;
    }
    const semiAI = HARDWARE_INVENTORY.semiAIs.find((item) => item.id === componentId);
    if (semiAI) {
      this.partFabrication.equipOrFabricate(shurikenId, 'semiAI', semiAI);
    }
  }

  /** Assigns SOLO, MASTER, or SLAVE coordination role via WorkshopStore invariants. */
  setRole(shurikenId: string, role: SquadRole): void {
    if (role === 'SLAVE') {
      const eligible = this.eligibleMasters();
      if (eligible.length === 0) return;
      const currentMasterId = this.activeShuriken()?.masterId;
      const validCurrent = eligible.find((m) => m.id === currentMasterId)?.id;
      this.workshopStore.setCoordination(shurikenId, 'SLAVE', validCurrent ?? eligible[0].id);
      return;
    }
    this.workshopStore.setCoordination(shurikenId, role);
  }

  /** Re-links a SLAVE drone to a different active MASTER from the dropdown. */
  onMasterSelect(shurikenId: string, event: Event): void {
    const masterId = (event.target as HTMLSelectElement).value;
    if (masterId) {
      this.workshopStore.setCoordination(shurikenId, 'SLAVE', masterId);
    }
  }
}
