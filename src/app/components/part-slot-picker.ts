import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';
import { STATUS_TONE_BADGE_CLASSES } from '../models/availability.model';
import { StatDelta } from '../utils/part-swap-preview.utils';

/** One choosable part in a slot, with the stat changes equipping it would cause. */
export interface PartPickerOption {
  /** Component ID, or '' for "None" on optional slots. */
  readonly id: string;
  readonly name: string;
  readonly isEquipped: boolean;
  readonly deltas: readonly StatDelta[];
  /** True when equipping this part would leave the drone unable to deploy (missing part, over the mass cap). */
  readonly breaksBuild: boolean;
  /** Copies waiting in the Part Stash (core_mechanics.md Section 6.8.4); starter parts are unlimited and show none. */
  readonly stashCount?: number;
  /** Fabrication price shown when no copy is held, e.g. `48 CR / 24 Scrap`; null for starter parts and held copies. */
  readonly priceText?: string | null;
  /** True when no copy is held and the player cannot pay for one, so choosing it would do nothing. */
  readonly unavailable?: boolean;
}

/**
 * Workshop part slot that expands in place into a list of parts, each showing the stat changes
 * it would cause before the player equips it.
 *
 * WHY: a native `<select>` cannot show anything per option, so players only learned what a swap
 * did after committing it. An in-place list (not a popover) needs no overlay positioning and
 * works the same on a 375px phone and on desktop. The parent owns which slot is open, so only
 * one list is expanded at a time and deltas are computed only for that slot.
 */
@Component({
  selector: 'app-part-slot-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [attr.data-testid]="'part-slot-' + slotId()">
      <button type="button"
              [id]="'slot-' + slotId()"
              [attr.aria-expanded]="expanded()"
              [attr.aria-controls]="'slot-' + slotId() + '-options'"
              (click)="toggled.emit()"
              class="sx-well w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-3 text-left bg-black/60 hover:bg-black/75">
        <span class="min-w-0">
          <span class="sx-label block text-cyan-300/90">{{ label() }}</span>
          <span class="block text-sm font-semibold text-white truncate">{{ equippedName() }}</span>
        </span>
        <svg viewBox="0 0 12 12" aria-hidden="true"
             class="w-3 h-3 shrink-0 text-cyan-300 transition-transform duration-150"
             [class.rotate-180]="expanded()" fill="currentColor">
          <path d="M1 4l5 5 5-5z" />
        </svg>
      </button>

      @if (expanded()) {
        <div role="radiogroup"
             [id]="'slot-' + slotId() + '-options'"
             [attr.aria-label]="label() + ' parts'"
             (keydown)="moveFocus($event)"
             class="mt-1 border border-cyan-800/60 bg-black/70 divide-y divide-white/10">
          @for (option of options(); track option.id) {
            <button type="button"
                    role="radio"
                    [attr.aria-checked]="option.isEquipped"
                    [disabled]="!!option.unavailable"
                    [attr.tabindex]="option.isEquipped || (!hasEquipped() && $first) ? 0 : -1"
                    [attr.data-testid]="'part-option-' + slotId() + '-' + (option.id || 'none')"
                    data-ui-cue="equip"
                    (click)="chosen.emit(option.id)"
                    class="w-full min-h-[44px] px-3 py-2 text-left flex flex-col gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-cyan-950/40 focus-visible:bg-cyan-950/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300"
                    [ngClass]="{ 'bg-cyan-950/50': option.isEquipped }">
              <span class="flex items-center justify-between gap-2">
                <span class="text-sm font-semibold text-white">{{ option.name }}</span>
                @if (option.isEquipped) {
                  <span class="sx-chip text-xs" [ngClass]="equippedBadgeClasses">Equipped</span>
                } @else if ((option.stashCount ?? 0) > 0) {
                  <span class="sx-chip text-xs border-cyan-500/60 text-cyan-200" [attr.data-testid]="'part-stash-' + (option.id || 'none')">In stash ×{{ option.stashCount }}</span>
                } @else if (option.priceText) {
                  <span class="sx-chip text-xs" [ngClass]="option.unavailable ? 'border-rose-500/60 text-rose-300' : 'border-amber-500/60 text-amber-200'"
                        [attr.data-testid]="'part-price-' + option.id">Fabricate · {{ option.priceText }}</span>
                }
              </span>
              @if (!option.isEquipped) {
                <span class="flex flex-wrap gap-x-3 gap-y-1" [attr.data-testid]="'part-deltas-' + (option.id || 'none')">
                  @if (option.breaksBuild) {
                    <span class="sx-chip text-xs" [ngClass]="dangerBadgeClasses">Cannot deploy</span>
                  }
                  @for (delta of option.deltas; track delta.key) {
                    <span class="sx-readout text-xs"
                          [attr.aria-label]="delta.statLabel + ' ' + delta.text"
                          [ngClass]="delta.isImprovement ? 'text-emerald-300' : 'text-rose-300'">{{ delta.text }}</span>
                  } @empty {
                    @if (!option.breaksBuild) {
                      <span class="text-xs text-slate-400">No stat change</span>
                    }
                  }
                </span>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartSlotPicker {
  /** Stable slot key used for element IDs and test IDs (e.g. `engine`, `energy-cell`). */
  readonly slotId = input.required<string>();
  readonly label = input.required<string>();
  readonly equippedName = input.required<string>();
  readonly options = input.required<readonly PartPickerOption[]>();
  readonly expanded = input.required<boolean>();

  /** Asks the parent to open or close this slot. */
  readonly toggled = output<void>();
  /** Emits the chosen component ID ('' means "None"). */
  readonly chosen = output<string>();

  protected readonly equippedBadgeClasses = STATUS_TONE_BADGE_CLASSES.success;
  protected readonly dangerBadgeClasses = STATUS_TONE_BADGE_CLASSES.danger;

  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Roving tab stop falls back to the first row when nothing in the slot is equipped. */
  protected hasEquipped(): boolean {
    return this.options().some((option) => option.isEquipped);
  }

  /**
   * Arrow keys move focus between parts, as in any ARIA radio group, so keyboard players can
   * scan the deltas without tabbing through every row. Selection still needs Enter or Space,
   * because equipping on focus would swap parts while the player is only comparing.
   */
  protected moveFocus(event: KeyboardEvent): void {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const rows = Array.from(
      this.hostElement.nativeElement.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );
    const currentIndex = rows.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = (currentIndex + step + rows.length) % rows.length;
    rows[nextIndex]?.focus();
  }
}
