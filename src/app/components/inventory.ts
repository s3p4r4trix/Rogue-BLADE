import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { GambitActionId, Trigger } from '../models/gambit-model';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col gap-4">
      <div class="sx-divider flex justify-between items-center gap-2">
        <h2 class="sx-title text-sm text-emerald-300">
          System Reference
        </h2>
        <span class="sx-chip border-emerald-800/70 bg-black/60 text-emerald-500">SOLO MVP</span>
      </div>

      <input type="text"
             [value]="searchQuery()"
             (input)="onSearch($event)"
             placeholder="Search triggers or actions..."
             class="sx-well w-full bg-black/70 border-emerald-900/70 text-emerald-200 placeholder:text-emerald-700 py-2 px-3 text-xs font-mono tracking-wide focus:outline-none focus:border-emerald-400 min-h-[40px]">

      @if (selectedTrigger(); as trig) {
        <div class="sx-well sx-accent-cyan p-3 bg-cyan-950/25 border-cyan-700/60 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="text-sm font-bold text-cyan-300 uppercase">{{ trig.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="sx-label shrink-0 text-gray-400 hover:text-white transition-colors">
              [Close]
            </button>
          </div>
          <p class="text-xs text-gray-200">{{ trig.description }}</p>
          @if (trig.requiredSensor) {
            <div class="text-xs font-bold"
                 [ngClass]="hasRequiredSensor(trig) ? 'text-cyan-400' : 'text-red-400'">
              Sensor Required: {{ trig.requiredSensor }}
              ({{ hasRequiredSensor(trig) ? 'Equipped' : 'Missing' }})
            </div>
          }
        </div>
      }

      @if (selectedAction(); as act) {
        @let config = getActionConfig(act.id);
        <div class="sx-well sx-accent-amber p-3 bg-orange-950/25 border-orange-700/60 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="text-sm font-bold text-orange-300 uppercase">{{ act.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="sx-label shrink-0 text-gray-400 hover:text-white transition-colors">
              [Close]
            </button>
          </div>
          <p class="text-xs text-gray-200">{{ act.description }}</p>
          @if (config) {
            <div class="grid grid-cols-3 gap-2 text-xs pt-1">
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-gray-400">Energy</div>
                <div class="sx-readout text-orange-300">{{ config.energyCost }} EU</div>
              </div>
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-gray-400">Duration</div>
                <div class="sx-readout text-orange-300">{{ config.duration }}s</div>
              </div>
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-gray-400">Cooldown</div>
                <div class="sx-readout text-orange-300">{{ config.cooldown }}s</div>
              </div>
            </div>
          }
        </div>
      }

      <div class="space-y-4 max-h-[420px] overflow-y-auto pr-1">
        @if (filteredTriggers().length > 0) {
          <section class="space-y-1.5">
            <h4 class="sx-label font-bold text-cyan-400">
              IF Conditions ({{ filteredTriggers().length }})
            </h4>
            @for (trig of filteredTriggers(); track trig.id) {
              <button (click)="workshopStore.setInfoItem(trig)"
                      class="sx-btn w-full text-left px-3 py-2 border text-xs font-bold uppercase tracking-wider flex justify-between items-center gap-2 min-h-[38px]"
                      [ngClass]="
                        selectedItem()?.id === trig.id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[inset_2px_0_0_rgb(34,211,238)]'
                          : hasRequiredSensor(trig)
                            ? 'bg-black/50 border-cyan-900/40 text-cyan-400 hover:border-cyan-500'
                            : 'bg-black/30 border-red-900/40 text-red-400/70'
                      ">
                <span class="min-w-0 break-words">{{ trig.name }}</span>
                <span class="sx-readout text-[10px] opacity-80 shrink-0">
                  {{ !hasRequiredSensor(trig) ? 'LOCKED' : isTriggerUsed(trig) ? 'USED' : 'INFO' }}
                </span>
              </button>
            }
          </section>
        }

        @if (filteredActions().length > 0) {
          <section class="space-y-1.5">
            <h4 class="sx-label font-bold text-orange-400">
              THEN Actions ({{ filteredActions().length }})
            </h4>
            @for (act of filteredActions(); track act.id) {
              <button (click)="workshopStore.setInfoItem(act)"
                      class="sx-btn w-full text-left px-3 py-2 border text-xs font-bold uppercase tracking-wider flex justify-between items-center gap-2 min-h-[38px]"
                      [ngClass]="
                        selectedItem()?.id === act.id
                          ? 'bg-orange-500/20 border-orange-400 text-orange-200 shadow-[inset_2px_0_0_rgb(251,146,60)]'
                          : 'bg-black/50 border-orange-900/40 text-orange-400 hover:border-orange-500'
                      ">
                <span class="min-w-0 break-words">{{ act.name }}</span>
                <span class="sx-readout text-[10px] opacity-80 shrink-0">{{ act.energyCost || 0 }} EU</span>
              </button>
            }
          </section>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Inventory {
  readonly workshopStore = inject(WorkshopStore);
  readonly selectedItem = this.workshopStore.selectedInfoItem;
  readonly searchQuery = signal('');

  readonly selectedTrigger = computed(() => {
    const item = this.selectedItem();
    return item && item.type === 'trigger' ? item : null;
  });

  readonly selectedAction = computed(() => {
    const item = this.selectedItem();
    return item && item.type === 'action' ? item : null;
  });

  readonly filteredTriggers = computed(() => {
    const query = this.searchQuery().toLowerCase();
    return this.workshopStore
      .availableTriggers()
      .filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          (t.description || '').toLowerCase().includes(query)
      );
  });

  readonly filteredActions = computed(() => {
    const query = this.searchQuery().toLowerCase();
    return this.workshopStore
      .availableActions()
      .filter(
        (a) =>
          a.name.toLowerCase().includes(query) ||
          (a.description || '').toLowerCase().includes(query)
      );
  });

  onSearch(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  hasRequiredSensor(trigger: Trigger): boolean {
    const sensor = this.workshopStore.activeShuriken().sensor;
    return !trigger.requiredSensor || sensor?.name === trigger.requiredSensor;
  }

  isTriggerUsed(trigger: Trigger): boolean {
    return this.workshopStore.routines().some((r) => r.trigger?.id === trigger.id);
  }

  getActionConfig(actionId: string) {
    return COMBAT_CONFIG.GAMBIT_ACTIONS[actionId as GambitActionId];
  }
}
