import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { Action, GambitActionId, Trigger } from '../models/gambit-model';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col gap-4">
      <div class="sx-divider">
        <h2 class="sx-title text-sm text-emerald-300">Reference</h2>
        <p class="mt-1 text-sm text-slate-400">Tap an item to read what it does.</p>
      </div>

      <input type="text"
             [value]="searchQuery()"
             (input)="onSearch($event)"
             aria-label="Search conditions and actions"
             placeholder="Search conditions and actions"
             class="sx-well w-full bg-black/70 border-emerald-900/70 text-white placeholder:text-slate-500 py-2 px-3 text-sm focus:outline-none focus:border-emerald-400 min-h-[44px]">

      @if (selectedTrigger(); as trig) {
        <div class="sx-well sx-accent-cyan p-3 bg-cyan-950/25 border-cyan-700/60 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="font-semibold text-cyan-200">{{ trig.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="shrink-0 text-sm text-slate-400 hover:text-white transition-colors">
              Close
            </button>
          </div>
          <p class="text-sm text-slate-200">{{ trig.description }}</p>
          @if (trig.requiredSensor) {
            <p class="text-sm"
               [ngClass]="hasRequiredSensor(trig) ? 'text-cyan-300' : 'text-slate-400'">
              Needs the {{ trig.requiredSensor }} sensor
              ({{ hasRequiredSensor(trig) ? 'equipped' : 'not equipped' }}).
            </p>
          }
        </div>
      }

      @if (selectedAction(); as act) {
        @let config = getActionConfig(act.id);
        <div class="sx-well sx-accent-amber p-3 bg-orange-950/25 border-orange-700/60 space-y-2">
          <div class="flex justify-between items-start gap-2">
            <h3 class="font-semibold text-amber-200">{{ act.name }}</h3>
            <button (click)="workshopStore.setInfoItem(null)" class="shrink-0 text-sm text-slate-400 hover:text-white transition-colors">
              Close
            </button>
          </div>
          <p class="text-sm text-slate-200">{{ act.description }}</p>
          @if (config) {
            <div class="grid grid-cols-3 gap-2 text-xs pt-1">
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-slate-400">Energy</div>
                <div class="sx-readout text-orange-300">{{ config.energyCost }} EU</div>
              </div>
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-slate-400">Duration</div>
                <div class="sx-readout text-orange-300">{{ config.duration }}s</div>
              </div>
              <div class="sx-well p-2 border-orange-900/50 text-center">
                <div class="sx-label text-slate-400">Cooldown</div>
                <div class="sx-readout text-orange-300">{{ config.cooldown }}s</div>
              </div>
            </div>
          }
        </div>
      }

      <div class="space-y-4 lg:max-h-[60vh] overflow-y-auto pr-1">
        @if (filteredTriggers().length > 0) {
          <section class="space-y-1.5">
            <h3 class="sx-label text-cyan-300">
              Conditions (IF) · {{ filteredTriggers().length }}
            </h3>
            @for (trig of filteredTriggers(); track trig.id) {
              <button (click)="workshopStore.setInfoItem(trig)"
                      class="sx-btn w-full text-left px-3 py-2 border text-sm flex justify-between items-center gap-2 min-h-[40px]"
                      [ngClass]="
                        selectedItem()?.id === trig.id
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[inset_2px_0_0_rgb(34,211,238)]'
                          : hasRequiredSensor(trig)
                            ? 'bg-black/50 border-cyan-900/40 text-cyan-100 hover:border-cyan-500'
                            : 'bg-black/30 border-slate-800 text-slate-500'
                      ">
                <span class="min-w-0 break-words">{{ trig.name }}</span>
                <span class="text-xs shrink-0"
                      [ngClass]="!hasRequiredSensor(trig) ? 'text-slate-500' : isTriggerUsed(trig) ? 'text-emerald-300' : 'text-slate-400'">
                  {{ !hasRequiredSensor(trig) ? 'Needs sensor' : isTriggerUsed(trig) ? 'In use' : '' }}
                </span>
              </button>
            }
          </section>
        }

        @if (filteredActions().length > 0) {
          <section class="space-y-1.5">
            <h3 class="sx-label text-amber-300">
              Actions (THEN) · {{ filteredActions().length }}
            </h3>
            @for (act of filteredActions(); track act.id) {
              <button (click)="workshopStore.setInfoItem(act)"
                      class="sx-btn w-full text-left px-3 py-2 border text-sm flex justify-between items-center gap-2 min-h-[40px]"
                      [ngClass]="
                        selectedItem()?.id === act.id
                          ? 'bg-orange-500/20 border-orange-400 text-orange-200 shadow-[inset_2px_0_0_rgb(251,146,60)]'
                          : 'bg-black/50 border-amber-900/40 text-amber-100 hover:border-amber-500'
                      ">
                <span class="min-w-0 break-words">{{ act.name }}</span>
                <span class="flex items-center gap-1.5 shrink-0">
                  @if (!isActionUnlocked(act)) {
                    <span class="text-xs text-slate-500">Needs Dagger</span>
                  }
                  <span class="sx-readout text-xs opacity-80">{{ act.energyCost || 0 }} EU</span>
                </span>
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

  isActionUnlocked(action: Action): boolean {
    return (
      !action.unlockedByComponentId ||
      this.workshopStore.unlockedComponentIds().includes(action.unlockedByComponentId)
    );
  }

  getActionConfig(actionId: string) {
    return COMBAT_CONFIG.GAMBIT_ACTIONS[actionId as GambitActionId];
  }
}
