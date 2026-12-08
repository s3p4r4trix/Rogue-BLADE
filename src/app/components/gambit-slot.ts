import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GambitRoutine } from '../models/gambit-model';
import { CyberOption } from '../models/hardware-model';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-gambit-slot',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="bg-black/65 border p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
         [ngClass]="isInvalid() ? 'border-rose-500 bg-rose-950/20' : 'border-emerald-700/50'">

      <!-- Priority Movement -->
      <div class="flex sm:flex-col items-center justify-between sm:justify-center gap-2 sm:pr-3 sm:border-r border-emerald-800/50">
        <button (click)="moveUp()"
                [disabled]="index() === 0"
                class="px-2 py-1 text-emerald-300 hover:bg-emerald-950/50 disabled:opacity-30 text-xs min-h-[36px]">
          ▲
        </button>
        <span class="text-emerald-300 font-bold text-xs">P{{ routine().priority }}</span>
        <button (click)="moveDown()"
                [disabled]="isLast()"
                class="px-2 py-1 text-emerald-300 hover:bg-emerald-950/50 disabled:opacity-30 text-xs min-h-[36px]">
          ▼
        </button>
      </div>

      <!-- Trigger Select -->
      <div class="flex-1 flex flex-col gap-1">
        <div class="flex justify-between items-center">
          <label class="text-xs uppercase font-bold"
                 [ngClass]="isInvalid() ? 'text-rose-400' : 'text-emerald-300'">
            IF Condition
          </label>
          @if (routine().trigger) {
            <button (click)="showTriggerInfo()" class="text-xs text-cyan-300 underline">
              Info
            </button>
          }
        </div>
        <select class="cyber-native-select"
                [value]="routine().trigger?.value || ''"
                (change)="onNativeTriggerChange($event)"
                (focus)="showTriggerInfo()">
          <option value="" disabled [selected]="!routine().trigger?.value">-- Select Trigger --</option>
          @for (opt of triggerOptions(); track opt.value) {
            <option [value]="opt.value"
                    [disabled]="opt.disabled"
                    [selected]="opt.value === (routine().trigger?.value || '')">
              {{ opt.label }}{{ opt.disabled ? ' [IN USE]' : '' }}
            </option>
          }
        </select>
      </div>

      <!-- Action Select -->
      <div class="flex-1 flex flex-col gap-1">
        <div class="flex justify-between items-center">
          <label class="text-xs uppercase font-bold"
                 [ngClass]="isInvalid() ? 'text-rose-400' : 'text-amber-300'">
            THEN Action
          </label>
          @if (routine().action) {
            <button (click)="showActionInfo()" class="text-xs text-amber-300 underline">
              Info
            </button>
          }
        </div>
        <select class="cyber-native-select"
                [value]="routine().action?.value || ''"
                (change)="onNativeActionChange($event)"
                (focus)="showActionInfo()">
          <option value="" disabled [selected]="!routine().action?.value">-- Select Action --</option>
          @for (opt of actionOptions(); track opt.value) {
            <option [value]="opt.value"
                    [selected]="opt.value === (routine().action?.value || '')">
              {{ opt.label }}
            </option>
          }
        </select>
      </div>

      <!-- Slot Controls -->
      <div class="flex sm:flex-col items-center justify-end gap-2 sm:border-l sm:border-emerald-800/50 sm:pl-3">
        @if (isInvalid()) {
          <span class="text-xs bg-rose-600 text-white font-bold px-2 py-0.5">HW FAIL</span>
        }
        <div class="flex sm:flex-col gap-2">
          <button class="px-2 py-1.5 border border-emerald-800/70 text-emerald-200 hover:text-amber-300 text-xs font-bold min-h-[36px]"
                  (click)="clearSlot()">
            CLR
          </button>
          <button class="px-2 py-1.5 border border-emerald-800/70 text-emerald-200 hover:text-rose-400 text-xs font-bold min-h-[36px]"
                  (click)="removeSlot()">
            DEL
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .cyber-native-select {
      @apply w-full bg-black/85 border border-emerald-800/70 text-emerald-200 px-3 py-2 text-sm font-bold outline-none min-h-[40px];
    }
    .cyber-native-select:focus {
      @apply border-emerald-400;
    }
    .cyber-native-select option {
      @apply bg-[#04090c] text-emerald-100;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GambitSlot {
  readonly routine = input.required<GambitRoutine>();
  readonly index = input.required<number>();

  readonly workshopStore = inject(WorkshopStore);

  readonly isInvalid = computed(() => !this.workshopStore.isRoutineValid(this.routine()));
  readonly isLast = computed(() => this.index() === this.workshopStore.routines().length - 1);

  readonly triggerOptions = computed(() => {
    const routines = this.workshopStore.routines();
    const usedTriggerIds = routines
      .filter((_, i) => i !== this.index())
      .map((r) => r.trigger?.id)
      .filter((id): id is NonNullable<typeof id> => !!id);

    return this.workshopStore.unlockedTriggers().map((t) => ({
      value: t.value,
      label: t.name,
      disabled: t.disabled || usedTriggerIds.includes(t.id)
    }));
  });

  readonly actionOptions = computed<CyberOption[]>(() =>
    this.workshopStore.unlockedActions().map((a) => ({
      value: a.value,
      label: `${a.name}${a.energyCost ? ' (' + a.energyCost + ' EU)' : ''}`
    }))
  );

  onNativeTriggerChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const trigger = this.workshopStore.availableTriggers().find((t) => t.value === value);
    if (trigger) {
      this.workshopStore.setTrigger(this.index(), trigger);
      this.workshopStore.setInfoItem(trigger);
    }
  }

  onNativeActionChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const action = this.workshopStore.availableActions().find((a) => a.value === value);
    if (action) {
      this.workshopStore.setAction(this.index(), action);
      this.workshopStore.setInfoItem(action);
    }
  }

  moveUp(): void {
    this.workshopStore.moveRoutineUp(this.index());
  }

  moveDown(): void {
    this.workshopStore.moveRoutineDown(this.index());
  }

  showTriggerInfo(): void {
    this.workshopStore.setInfoItem(this.routine().trigger);
  }

  showActionInfo(): void {
    this.workshopStore.setInfoItem(this.routine().action);
  }

  clearSlot(): void {
    this.workshopStore.clearSlot(this.index());
  }

  removeSlot(): void {
    this.workshopStore.removeRoutine(this.index());
  }
}
