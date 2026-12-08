import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CyberOption, Shuriken, SquadRole } from '../models/hardware-model';
import { WorkshopStore } from '../services/workshop.store';
import { SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';
import { countLinkedSlaves, getBayNumber, getEligibleMasters } from '../utils/squad-link.utils';

interface BaySlotView {
  bayNumber: number;
  shuriken: Shuriken | null;
  isActive: boolean;
}

/**
 * Shared mobile-first squad switcher, Semi-AI selector, and SOLO/MASTER/SLAVE link panel
 * mounted in both HardwareWorkshop and RoutineCompiler.
 */
@Component({
  selector: 'app-squad-bay-controls',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section data-testid="squad-bay-controls"
             class="substrata-panel border border-cyan-500/35 p-3 sm:p-4 space-y-3">
      <!-- Bay Switcher (Bays 1-5) -->
      <div class="space-y-2">
        <div class="grid grid-cols-5 gap-1.5">
          @for (bay of bays(); track bay.bayNumber) {
            <button type="button"
                    [attr.data-testid]="'bay-tab-' + bay.bayNumber"
                    [attr.aria-pressed]="bay.isActive"
                    [disabled]="!bay.shuriken"
                    (click)="selectBay(bay.shuriken)"
                    class="sx-btn min-h-[48px] min-w-0 px-1.5 py-1.5 border flex flex-col items-center justify-center gap-0.5 disabled:opacity-45 disabled:cursor-not-allowed"
                    [ngClass]="bay.shuriken
                      ? bay.isActive
                        ? 'bg-cyan-950/65 border-cyan-400 text-white shadow-[inset_0_-2px_0_rgb(34,211,238),inset_0_0_14px_rgba(34,211,238,0.22)]'
                        : 'bg-black/60 border-cyan-900/60 text-cyan-300 hover:border-cyan-500 hover:bg-cyan-950/30'
                      : 'bg-black/30 border-gray-800 text-gray-500'">
              <span class="text-xs font-bold tracking-wider truncate w-full text-center">BAY {{ bay.bayNumber }}</span>
              @if (bay.shuriken; as drone) {
                <span class="text-[10px] font-bold uppercase tracking-wide truncate w-full text-center"
                      [ngClass]="getRoleTextClass(drone.coordinationMode)">
                  {{ roleShortLabel[drone.coordinationMode] }}
                </span>
              } @else {
                <span class="text-[10px] uppercase truncate w-full text-center text-gray-500">LOCKED</span>
              }
            </button>
          }
        </div>

        @if (hasLockedBays()) {
          <div class="text-xs text-purple-300">
            <a routerLink="/genesis"
               data-testid="bay-unlock-link"
               class="underline hover:text-purple-200">
              Unlock Bays 2–5 in Genesis Chamber
            </a>
          </div>
        }
      </div>

      @if (activeShuriken(); as active) {
        <div class="sx-title text-xs text-cyan-300 pt-2 truncate bg-[linear-gradient(90deg,rgba(34,211,238,0.35),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
          {{ active.name }} // BAY {{ activeBayNumber() }}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <!-- Semi-AI Slot -->
          <div class="sx-well p-2.5 space-y-1.5">
            <label for="semi-ai-select" class="sx-label block text-cyan-400/85">
              Semi-AI Module
            </label>
            <select id="semi-ai-select"
                    data-testid="semi-ai-select"
                    class="cyber-native-select text-cyan-100"
                    [value]="active.semiAI?.id || ''"
                    (change)="onSemiAiChange(active.id, $event)">
              @for (opt of semiAiOptions(); track opt.value) {
                <option [value]="opt.value" [selected]="opt.value === (active.semiAI?.id || '')">
                  {{ opt.label }}
                </option>
              }
            </select>
          </div>

          <!-- Squad Link Control -->
          <div class="sx-well p-2.5 space-y-2">
            <div class="sx-label text-cyan-400/85">Squad Link</div>
            <div class="grid grid-cols-3 gap-1.5">
              <button type="button"
                      data-testid="link-solo"
                      [attr.aria-pressed]="active.coordinationMode === 'SOLO'"
                      (click)="setRole(active.id, 'SOLO')"
                      class="sx-btn min-h-[40px] border text-xs font-bold uppercase"
                      [ngClass]="active.coordinationMode === 'SOLO'
                        ? 'bg-cyan-950/60 border-cyan-400 text-cyan-200 shadow-[inset_0_0_14px_rgba(34,211,238,0.25)]'
                        : 'bg-black border-cyan-900/50 text-cyan-500 hover:border-cyan-600'">
                SOLO
              </button>
              <button type="button"
                      data-testid="link-master"
                      [attr.aria-pressed]="active.coordinationMode === 'MASTER'"
                      [disabled]="!active.semiAI"
                      (click)="setRole(active.id, 'MASTER')"
                      class="sx-btn min-h-[40px] border text-xs font-bold uppercase disabled:opacity-40 disabled:cursor-not-allowed"
                      [ngClass]="active.coordinationMode === 'MASTER'
                        ? 'bg-amber-950/60 border-amber-400 text-amber-200 shadow-[inset_0_0_14px_rgba(251,191,36,0.25)]'
                        : 'bg-black border-amber-900/50 text-amber-500 hover:border-amber-600'">
                MASTER
              </button>
              <button type="button"
                      data-testid="link-slave"
                      [attr.aria-pressed]="active.coordinationMode === 'SLAVE'"
                      [disabled]="eligibleMasters().length === 0"
                      (click)="setRole(active.id, 'SLAVE')"
                      class="sx-btn min-h-[40px] border text-xs font-bold uppercase disabled:opacity-40 disabled:cursor-not-allowed"
                      [ngClass]="active.coordinationMode === 'SLAVE'
                        ? 'bg-purple-950/60 border-purple-400 text-purple-200 shadow-[inset_0_0_14px_rgba(192,132,252,0.25)]'
                        : 'bg-black border-purple-900/50 text-purple-400 hover:border-purple-600'">
                SLAVE
              </button>
            </div>

            @if (active.coordinationMode === 'SLAVE' && eligibleMasters().length > 1) {
              <div class="space-y-1">
                <label for="master-select" class="sx-label block text-purple-300">
                  Linked Master
                </label>
                <select id="master-select"
                        data-testid="master-select"
                        class="cyber-native-select text-xs text-purple-200 border-purple-900/60 hover:border-purple-600 focus:border-purple-400 min-h-[38px]"
                        [value]="active.masterId || ''"
                        (change)="onMasterSelect(active.id, $event)">
                  @for (master of eligibleMasters(); track master.id) {
                    <option [value]="master.id" [selected]="master.id === active.masterId">
                      {{ master.name }}
                    </option>
                  }
                </select>
              </div>
            }

            <div data-testid="link-status" class="text-xs text-gray-300/90 tracking-wide border-l-2 border-cyan-700/60 pl-2">
              {{ linkStatusText() }}
            </div>
            @if (!active.semiAI) {
              <div class="text-[11px] text-amber-400/90">
                Equip a Semi-AI module to enable MASTER.
              </div>
            }
          </div>
        </div>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SquadBayControls {
  private readonly workshopStore = inject(WorkshopStore);

  protected readonly roleShortLabel = SQUAD_ROLE_SHORT_LABEL;
  readonly activeShuriken = this.workshopStore.activeShuriken;

  readonly bays = computed<BaySlotView[]>(() => {
    const fleet = this.workshopStore.availableShurikens();
    const activeId = this.activeShuriken()?.id;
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
        isActive: !!shuriken && shuriken.id === activeId
      });
    }
    return slots;
  });

  readonly hasLockedBays = computed(() => this.bays().some((bay) => !bay.shuriken));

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
    const unlockedSemiAIs = HARDWARE_INVENTORY.semiAIs
      .filter((ai) => unlockedIds.includes(ai.id) || ai.id === equippedId)
      .map((ai) => ({
        value: ai.id,
        label: `${ai.name} (IFF ${ai.iffAccuracy}%)`
      }));
    return [{ value: '', label: 'NONE [DUMB-DRONE]' }, ...unlockedSemiAIs];
  });

  readonly eligibleMasters = computed(() => {
    const active = this.activeShuriken();
    if (!active) return [];
    return getEligibleMasters(this.workshopStore.availableShurikens(), active.id);
  });

  readonly linkStatusText = computed(() => {
    const active = this.activeShuriken();
    const fleet = this.workshopStore.availableShurikens();
    if (!active) return 'Autonomous (no swarm link)';
    if (active.coordinationMode === 'MASTER') {
      const linked = countLinkedSlaves(fleet, active.id);
      return `Linked Slaves: ${linked} / ${COMBAT_CONFIG.SWARM.MAX_SLAVES_PER_MASTER}`;
    }
    if (active.coordinationMode === 'SLAVE') {
      const masterName = fleet.find((d) => d.id === active.masterId)?.name || 'Unassigned';
      return `Linked to ${masterName}`;
    }
    return 'Autonomous (no swarm link)';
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
      this.workshopStore.equipComponent(shurikenId, 'semiAI', null);
      return;
    }
    const semiAI = HARDWARE_INVENTORY.semiAIs.find((item) => item.id === componentId);
    if (semiAI) {
      this.workshopStore.equipComponent(shurikenId, 'semiAI', semiAI);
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

  /** Maps SquadRole to compact badge text color on bay tabs. */
  getRoleTextClass(role: SquadRole): string {
    if (role === 'MASTER') return 'text-amber-300';
    if (role === 'SLAVE') return 'text-purple-300';
    return 'text-cyan-400';
  }
}
