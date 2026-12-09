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
    <div class="sx-well p-3 grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-3 gap-y-3"
         [ngClass]="isInvalid() ? 'border-rose-500/80 bg-rose-950/20' : isOverCapacity() ? 'border-amber-500/60 opacity-80' : isFocusFireNonFollower() || isWrongChassis() ? 'border-amber-500/60' : 'border-emerald-700/50 hover:border-emerald-500/70'">

      <!-- Priority: number plus move buttons -->
      <div class="row-span-2 sm:row-span-1 flex flex-col items-center gap-1">
        <button type="button" (click)="moveUp()" [disabled]="index() === 0"
                [attr.aria-label]="'Move rule ' + routine().priority + ' up'"
                class="sx-btn w-11 h-11 border border-emerald-800/60 bg-black/50 text-emerald-200 hover:border-emerald-500 disabled:opacity-30 disabled:cursor-not-allowed">
          <svg viewBox="0 0 24 24" aria-hidden="true" class="w-4 h-4 mx-auto fill-none stroke-current" stroke-width="2"><path d="m6 15 6-6 6 6" /></svg>
        </button>
        <span class="sx-readout text-lg text-white" [attr.aria-label]="'Priority ' + routine().priority">{{ routine().priority }}</span>
        <button type="button" (click)="moveDown()" [disabled]="isLast()"
                [attr.aria-label]="'Move rule ' + routine().priority + ' down'"
                class="sx-btn w-11 h-11 border border-emerald-800/60 bg-black/50 text-emerald-200 hover:border-emerald-500 disabled:opacity-30 disabled:cursor-not-allowed">
          <svg viewBox="0 0 24 24" aria-hidden="true" class="w-4 h-4 mx-auto fill-none stroke-current" stroke-width="2"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>

      <!-- IF -->
      <div class="min-w-0 space-y-1">
        <label [for]="'trigger-' + index()" class="sx-label block text-cyan-300">If</label>
        <select [id]="'trigger-' + index()"
                class="cyber-native-select text-white"
                [value]="routine().trigger?.value || ''"
                (change)="onNativeTriggerChange($event)"
                (focus)="showTriggerInfo()">
          <option value="" disabled [selected]="!routine().trigger?.value">Choose a condition…</option>
          @for (opt of triggerOptions(); track opt.value) {
            <option [value]="opt.value"
                    [disabled]="opt.disabled"
                    [selected]="opt.value === (routine().trigger?.value || '')">
              {{ opt.label }}{{ opt.disabled ? ' (in use)' : '' }}
            </option>
          }
        </select>
        @if (routine().trigger?.description; as description) {
          <p class="text-xs text-slate-400 line-clamp-2">{{ description }}</p>
        }
      </div>

      <!-- THEN -->
      <div class="min-w-0 space-y-1 col-start-2 sm:col-start-auto">
        <label [for]="'action-' + index()" class="sx-label block text-amber-300">Then</label>
        <select [id]="'action-' + index()"
                class="cyber-native-select text-white"
                [value]="routine().action?.value || ''"
                (change)="onNativeActionChange($event)"
                (focus)="showActionInfo()">
          <option value="" disabled [selected]="!routine().action?.value">Choose an action…</option>
          @for (opt of actionOptions(); track opt.value) {
            <option [value]="opt.value" [selected]="opt.value === (routine().action?.value || '')">
              {{ opt.label }}
            </option>
          }
        </select>
        @if (routine().action?.description; as description) {
          <p class="text-xs text-slate-400 line-clamp-2">{{ description }}</p>
        }
      </div>

      <!-- Clear / remove -->
      <div class="col-span-2 sm:col-span-1 flex sm:flex-col justify-end gap-2">
        <button type="button" (click)="clearSlot()"
                [attr.aria-label]="'Clear rule ' + routine().priority"
                class="sx-btn min-h-[44px] px-3 border border-emerald-800/70 bg-black/50 text-slate-200 hover:border-amber-500/70 hover:text-amber-200 text-sm">
          Clear
        </button>
        <button type="button" (click)="removeSlot()"
                [attr.aria-label]="'Remove rule ' + routine().priority"
                class="sx-btn min-h-[44px] px-3 border border-emerald-800/70 bg-black/50 text-slate-200 hover:border-rose-500/70 hover:text-rose-200 text-sm">
          Remove
        </button>
      </div>

      @if (isInvalid()) {
        <p role="status" class="col-span-full text-sm text-rose-200 border-l-2 border-rose-500 pl-2">
          Needs the {{ routine().trigger?.requiredSensor }} sensor. Equip it in the Workshop or this rule is skipped.
        </p>
      }
      @if (isOverCapacity()) {
        <p data-testid="gambit-capacity-warning" role="status" class="col-span-full text-sm text-amber-200 border-l-2 border-amber-500 pl-2">
          Inactive: exceeds this processor's {{ processorCapacity() }}-slot limit. Equip a larger processor or remove a rule above.
        </p>
      }
      @if (isWrongChassis()) {
        <p data-testid="gambit-chassis-warning" role="status" class="col-span-full text-sm text-amber-200 border-l-2 border-amber-500 pl-2">
          {{ routine().action?.name }} only runs on the Dagger chassis. Equip it in the Workshop or this rule is skipped.
        </p>
      }
      @if (isFocusFireNonFollower()) {
        <p data-testid="gambit-role-warning" role="status" class="col-span-full text-sm text-amber-200 border-l-2 border-amber-500 pl-2">
          Focus Fire only runs when this drone is set to Follower in the Workshop; otherwise this rule is skipped.
        </p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GambitSlot {
  readonly routine = input.required<GambitRoutine>();
  readonly index = input.required<number>();

  readonly workshopStore = inject(WorkshopStore);

  readonly isInvalid = computed(() => !this.workshopStore.isRoutineValid(this.routine()));
  readonly processorCapacity = computed(
    () => this.workshopStore.activeShuriken()?.processor?.routineCapacity ?? 2
  );
  readonly isOverCapacity = computed(() => this.index() >= this.processorCapacity());
  readonly isFocusFireNonFollower = computed(
    () =>
      this.routine().action?.id === 'act_focus_master_target' &&
      this.workshopStore.activeShuriken()?.coordinationMode !== 'SLAVE'
  );
  /** WHY: A chassis-bound action on the wrong chassis is skipped in combat, so the rule must say so. */
  readonly isWrongChassis = computed(() => {
    const requiredFormId = this.routine().action?.requiredFormId;
    return !!requiredFormId && this.workshopStore.activeShuriken()?.formDesign?.id !== requiredFormId;
  });
  readonly isLast = computed(() => this.index() === this.workshopStore.routines().length - 1);

  readonly triggerOptions = computed(() => {
    const routines = this.workshopStore.routines();
    const usedTriggerIds = routines
      .filter((_, i) => i !== this.index())
      .map((r) => r.trigger?.id)
      .filter((id): id is NonNullable<typeof id> => !!id);

    const options = this.workshopStore.unlockedTriggers().map((t) => ({
      value: t.value,
      label: t.name,
      disabled: t.disabled || usedTriggerIds.includes(t.id)
    }));

    const current = this.routine().trigger;
    if (current && !options.some((opt) => opt.value === current.value)) {
      options.push({
        value: current.value,
        label: current.requiredSensor ? `${current.name} (needs ${current.requiredSensor})` : current.name,
        disabled: false
      });
    }

    return options;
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
