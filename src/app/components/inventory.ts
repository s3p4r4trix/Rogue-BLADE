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
      <div class="flex justify-between items-center border-b border-green-800 pb-2">
        <h2 class="text-sm font-bold uppercase tracking-widest text-green-400">
          System Reference
        </h2>
        <span class="text-xs text-green-600 font-mono">SOLO MVP</span>
      </div>

      <input type="text"
             [value]="searchQuery()"
             (input)="onSearch($event)"
             placeholder="Search triggers or actions..."
             class="w-full bg-black/70 border border-green-900/60 text-green-300 py-2 px-3 text-xs font-mono focus:outline-none focus:border-green-500 min-h-[40px]">

      @if (selectedTrigger(); as trig) {
        <div class="p-3 bg-cyan-950/20 border border-cyan-700/50 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="text-sm font-bold text-cyan-300 uppercase">{{ trig.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="text-xs text-gray-400 hover:text-white">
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
        <div class="p-3 bg-orange-950/20 border border-orange-700/50 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="text-sm font-bold text-orange-300 uppercase">{{ act.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="text-xs text-gray-400 hover:text-white">
              [Close]
            </button>
          </div>
          <p class="text-xs text-gray-200">{{ act.description }}</p>
          @if (config) {
            <div class="grid grid-cols-3 gap-2 text-xs pt-1">
              <div class="bg-black/50 p-2 border border-orange-900/40 text-center">
                <div class="text-gray-400">Energy</div>
                <div class="font-bold text-orange-300">{{ config.energyCost }} EU</div>
              </div>
              <div class="bg-black/50 p-2 border border-orange-900/40 text-center">
                <div class="text-gray-400">Duration</div>
                <div class="font-bold text-orange-300">{{ config.duration }}s</div>
              </div>
              <div class="bg-black/50 p-2 border border-orange-900/40 text-center">
                <div class="text-gray-400">Cooldown</div>
                <div class="font-bold text-orange-300">{{ config.cooldown }}s</div>
              </div>
            </div>
          }
        </div>
      }

      <div class="space-y-4 max-h-[420px] overflow-y-auto pr-1">
        @if (filteredTriggers().length > 0) {
          <section class="space-y-1.5">
            <h4 class="text-xs text-cyan-400 uppercase font-bold">
              IF Conditions ({{ filteredTriggers().length }})
            </h4>
            @for (trig of filteredTriggers(); track trig.id) {
              <button (click)="workshopStore.setInfoItem(trig)"
                      class="w-full text-left px-3 py-2 border text-xs font-bold uppercase flex justify-between items-center min-h-[38px]"
                      [ngClass]="
                        selectedItem()?.id === trig.id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : hasRequiredSensor(trig)
                            ? 'bg-black/50 border-cyan-900/40 text-cyan-400 hover:border-cyan-500'
                            : 'bg-black/30 border-red-900/40 text-red-400/70'
                      ">
                <span>{{ trig.name }}</span>
                <span class="text-xs">
                  {{ !hasRequiredSensor(trig) ? 'LOCKED' : isTriggerUsed(trig) ? 'USED' : 'INFO' }}
                </span>
              </button>
            }
          </section>
        }

        @if (filteredActions().length > 0) {
          <section class="space-y-1.5">
            <h4 class="text-xs text-orange-400 uppercase font-bold">
              THEN Actions ({{ filteredActions().length }})
            </h4>
            @for (act of filteredActions(); track act.id) {
              <button (click)="workshopStore.setInfoItem(act)"
                      class="w-full text-left px-3 py-2 border text-xs font-bold uppercase flex justify-between items-center min-h-[38px]"
                      [ngClass]="
                        selectedItem()?.id === act.id
                          ? 'bg-orange-500/20 border-orange-400 text-orange-200'
                          : 'bg-black/50 border-orange-900/40 text-orange-400 hover:border-orange-500'
                      ">
                <span>{{ act.name }}</span>
                <span class="text-xs">{{ act.energyCost || 0 }} EU</span>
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
