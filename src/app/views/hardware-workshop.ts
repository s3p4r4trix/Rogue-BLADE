import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { PartPickerOption, PartSlotPicker } from '../components/part-slot-picker';
import { PageHeader } from '../components/page-header';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { SalvagePicker } from '../components/salvage-picker';
import { DroneRepairBar } from '../components/drone-repair-bar';
import { SquadBayControls } from '../components/squad-bay-controls';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { FormDesign, Shuriken } from '../models/hardware-model';
import { PartFabricationService } from '../services/part-fabrication.service';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { computeStatDeltas } from '../utils/part-swap-preview.utils';
import { isStarterPart } from '../data/hardware-inventory.data';
import { formatCostShort } from '../utils/economy.utils';

/** Shuriken slots edited through the part pickers (chassis and AI module have their own controls). */
type PartSlotKey = 'engine' | 'hull' | 'blade' | 'energyCell' | 'reactor' | 'processor' | 'sensor' | 'shield';

interface PartSlotDefinition {
  readonly key: PartSlotKey;
  /** Kebab-case key kept from the old selects so `#slot-*` IDs and test hooks stay stable. */
  readonly slotId: string;
  readonly label: string;
  readonly inventoryKey: 'engines' | 'hulls' | 'blades' | 'energyCells' | 'reactors' | 'processors' | 'sensors' | 'shields';
  /** Only the shield slot may be empty (core_mechanics §3 lists every other slot as mandatory). */
  readonly allowsNone: boolean;
}

/** Display order of the part slots, matching the previous dropdown grid. */
const PART_SLOTS: readonly PartSlotDefinition[] = [
  { key: 'engine', slotId: 'engine', label: 'Engine', inventoryKey: 'engines', allowsNone: false },
  { key: 'hull', slotId: 'hull', label: 'Hull', inventoryKey: 'hulls', allowsNone: false },
  { key: 'blade', slotId: 'blade', label: 'Blade', inventoryKey: 'blades', allowsNone: false },
  { key: 'energyCell', slotId: 'energy-cell', label: 'Energy Cell', inventoryKey: 'energyCells', allowsNone: false },
  { key: 'reactor', slotId: 'reactor', label: 'Reactor', inventoryKey: 'reactors', allowsNone: false },
  { key: 'processor', slotId: 'processor', label: 'Processor', inventoryKey: 'processors', allowsNone: false },
  { key: 'sensor', slotId: 'sensor', label: 'Sensor', inventoryKey: 'sensors', allowsNone: false },
  { key: 'shield', slotId: 'shield', label: 'Shield', inventoryKey: 'shields', allowsNone: true },
];

@Component({
  selector: 'app-hardware-workshop',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeader, DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls, PartSlotPicker, DroneRepairBar, SalvagePicker],
  template: `
    <div class="substrata-room-stage sx-accent-cyan text-cyan-100 p-4 sm:p-6">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/workshop.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <app-page-header title="Workshop"
                         eyebrow="Hardware bay"
                         summary="Pick a drone, choose its chassis, and equip parts. Changes save automatically." />

        <app-squad-bay-controls />

        <app-salvage-picker />

        <app-drone-repair-bar />

        @if (activeShuriken(); as shuriken) {
          <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-5 items-start">
          <section aria-label="Build" class="substrata-panel border border-cyan-500/35 p-4 sm:p-6 space-y-6">
            <!-- Drone name -->
            <div class="flex items-end gap-2 max-w-md">
              <div class="flex-1 min-w-0">
                <label for="drone-name" class="sx-label block text-cyan-300/90 mb-1.5">Drone name</label>
                <input id="drone-name"
                       type="text"
                       [value]="shuriken.name"
                       #nameInput
                       (keyup.enter)="rename(shuriken.id, nameInput.value)"
                       class="sx-well w-full bg-black/75 border-cyan-600/60 text-white font-semibold px-3 py-2 text-sm outline-none focus:border-cyan-300 min-h-[44px]">
              </div>
              <button (click)="rename(shuriken.id, nameInput.value)"
                      class="sx-btn bg-cyan-950/60 border border-cyan-500/70 text-cyan-100 hover:bg-cyan-900/60 hover:border-cyan-300 px-4 text-sm font-semibold min-h-[44px]">
                Rename
              </button>
            </div>

            <div class="space-y-3 p-2 sm:p-3 bg-[radial-gradient(ellipse_at_50%_35%,rgba(34,211,238,0.10),transparent_70%)]">
              <app-drone-turntable [shuriken]="shuriken" mode="solid" [transparent]="true" />

              <!-- Visual 5-Chassis Selector Strip -->
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="chassis-strip-label" class="sx-title text-sm text-cyan-300">
                    Chassis
                  </h2>
                  <span class="text-sm text-slate-300 min-w-0 flex flex-wrap items-center gap-2">
                    <span>{{ shuriken.formDesign?.name }}: {{ shuriken.formDesign?.description }}</span>
                    @if (shuriken.formDesign?.traitNote; as traitNote) {
                      <span data-testid="chassis-trait-note"
                            class="sx-chip border-rose-400/60 bg-rose-950/50 text-rose-200">
                        {{ traitNote }}
                      </span>
                    }
                  </span>
                </div>

                <div role="radiogroup"
                     aria-labelledby="chassis-strip-label"
                     data-testid="chassis-selector-strip"
                     class="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  @for (card of chassisCards(); track card.form.id) {
                    <button type="button"
                            role="radio"
                            [attr.data-testid]="'chassis-card-' + card.form.shape"
                            [attr.aria-checked]="card.isEquipped"
                            [attr.tabindex]="card.isEquipped ? 0 : -1"
                            [disabled]="!card.isUnlocked || card.unavailable"
                            (click)="selectFormDesign(shuriken.id, card.form)"
                            (keydown)="onChassisKeydown($event, shuriken.id, $index)"
                            class="group sx-well sx-btn relative p-2.5 text-left flex flex-col justify-between gap-1.5 min-h-[96px] min-w-0 disabled:opacity-45 disabled:cursor-not-allowed"
                            [ngClass]="card.isEquipped
                              ? 'border-cyan-300 bg-cyan-950/60 shadow-[inset_0_0_22px_rgba(34,211,238,0.28)] text-white'
                              : card.isUnlocked
                                ? 'border-cyan-800/60 bg-black/55 text-cyan-200 hover:border-cyan-400 hover:bg-cyan-950/30'
                                : 'border-slate-800 bg-black/40 text-slate-500'">
                      <div class="min-w-0">
                        <span class="block text-sm font-semibold truncate">{{ card.form.name }}</span>
                        <span class="block text-xs"
                              [ngClass]="card.isEquipped ? 'text-emerald-300' : 'text-slate-400'">
                          {{ card.isEquipped ? 'Equipped' : !card.isUnlocked ? 'Locked' : card.stashCount > 0 ? 'In stash ×' + card.stashCount : card.priceText ? 'Fabricate · ' + card.priceText : 'Available' }}
                        </span>
                      </div>

                      <!-- Canonical Silhouette Vector Preview (Zero Quadcopters) -->
                      <div class="flex justify-center py-0.5 transition-transform duration-200 group-hover:scale-105 drop-shadow-[0_0_6px_currentColor]">
                        @switch (card.form.shape) {
                          @case ('shuriken') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-cyan-300" fill="currentColor">
                              <path d="M20 2 L24 15 L38 20 L24 25 L20 38 L16 25 L2 20 L16 15 Z" />
                              <circle cx="20" cy="20" r="3" fill="#04090c" />
                            </svg>
                          }
                          @case ('disc') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-amber-300" fill="none" stroke="currentColor" stroke-width="2.5">
                              <circle cx="20" cy="20" r="14" />
                              <circle cx="20" cy="20" r="8" stroke-dasharray="4 3" />
                              <circle cx="20" cy="20" r="3" fill="currentColor" />
                            </svg>
                          }
                          @case ('dagger') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-rose-400" fill="currentColor">
                              <path d="M20 3 L26 24 L33 32 L20 28 L7 32 L14 24 Z" />
                            </svg>
                          }
                          @case ('sphere') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" stroke-width="2.2">
                              <circle cx="20" cy="20" r="13" />
                              <ellipse cx="20" cy="20" rx="13" ry="5" />
                              <line x1="20" y1="7" x2="20" y2="33" />
                            </svg>
                          }
                          @case ('ion-edge') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-sky-300" fill="none" stroke="currentColor" stroke-width="2.4">
                              <circle cx="20" cy="20" r="15" />
                              <circle cx="20" cy="20" r="7" fill="currentColor" opacity="0.45" />
                              <line x1="9" y1="9" x2="14" y2="14" />
                              <line x1="31" y1="9" x2="26" y2="14" />
                              <line x1="9" y1="31" x2="14" y2="26" />
                              <line x1="31" y1="31" x2="26" y2="26" />
                            </svg>
                          }
                        }
                      </div>

                      <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs text-slate-300">
                        <span>Speed <span class="sx-readout">{{ card.form.speedMult }}x</span></span>
                        <span class="text-right">Dmg <span class="sx-readout">{{ card.form.damageMult }}x</span></span>
                        <span>Crit <span class="sx-readout">{{ card.form.critChanceMult ?? 1 }}x</span></span>
                        <span class="text-right">Armor <span class="sx-readout">{{ card.form.armorMult ?? 1 }}x</span></span>
                      </div>
                    </button>
                  }
                </div>
              </div>
            </div>

            <!-- Part pickers -->
            <div class="space-y-3">
            <h2 class="sx-title text-sm text-cyan-300">Parts</h2>
            <p class="text-sm text-slate-300">Tap a slot to compare parts. Each part shows how your stats would change.</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 items-start">
              @for (slot of partSlots(); track slot.slotId) {
                <app-part-slot-picker [slotId]="slot.slotId"
                                      [label]="slot.label"
                                      [equippedName]="slot.equippedName"
                                      [options]="slot.options"
                                      [expanded]="slot.expanded"
                                      [ngClass]="{ 'sm:col-span-2': slot.expanded }"
                                      (toggled)="toggleSlot(slot.key)"
                                      (chosen)="equipPart(shuriken.id, slot.key, $event)" />
              }
            </div>
            </div>

            <p class="pt-4 border-t border-white/10 text-sm text-slate-300">
              @if (isActiveShurikenDeployable()) {
                Build looks good. Next,
                <a routerLink="/routine" class="text-emerald-300 underline hover:text-emerald-200">program its gambits</a>
                or
                <a routerLink="/liberation" class="text-rose-300 underline hover:text-rose-200">choose a mission</a>.
              } @else if (isDeployable()) {
                This drone cannot deploy yet. Fix the problems listed under Stats. Other bays can still
                <a routerLink="/liberation" class="text-rose-300 underline hover:text-rose-200">choose a mission</a>.
              } @else {
                No drone can deploy yet. Fix the problems listed under Stats.
              }
            </p>
          </section>

          <div class="lg:sticky lg:top-20">
            @if (activeShurikenStats(); as stats) {
              <app-drone-diagnostics-panel [stats]="stats" [shuriken]="shuriken" />
            }
          </div>
          </div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HardwareWorkshop {
  readonly workshopStore = inject(WorkshopStore);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly partFabrication = inject(PartFabricationService);
  private readonly playerStore = inject(PlayerStore);

  readonly inventory = HARDWARE_INVENTORY;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  constructor() {
    // Sync DOM input directly so switching between identically named bays clears unsaved text.
    effect(() => {
      const shuriken = this.activeShuriken();
      const inputEl = this.nameInput()?.nativeElement;
      if (shuriken && inputEl) {
        inputEl.value = shuriken.name;
      }
    });
  }

  readonly activeShurikenStats = computed(() => {
    const shuriken = this.activeShuriken();
    return shuriken
      ? this.statsService.calculateStats(shuriken, {
          fleet: this.workshopStore.availableShurikens()
        })
      : null;
  });

  /** Whether the currently inspected bay's drone is valid for deployment. */
  readonly isActiveShurikenDeployable = computed(
    () => this.activeShurikenStats()?.isDeployable ?? false
  );

  /** Fleet-level deployability invariant to which bay tab is currently inspected. */
  readonly isDeployable = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    return fleet.some(
      (shuriken) => this.statsService.calculateStats(shuriken, { fleet }).isDeployable
    );
  });

  readonly chassisCards = computed(() => {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    const equippedId = this.activeShuriken()?.formDesign?.id;
    this.playerStore.resources();
    return this.inventory.formDesigns.map((form) => {
      const availability = this.partAvailability(form.id);
      const isEquipped = form.id === equippedId;
      return {
        form,
        isUnlocked: unlockedIds.includes(form.id) || isEquipped,
        isEquipped,
        stashCount: availability.stashCount,
        priceText: availability.priceText,
        unavailable: !isEquipped && availability.unavailable
      };
    });
  });

  /**
   * Stash copies, price, and whether a part can be taken at all right now (Section 6.8.4). Reads the
   * stash and balance signals, so any computed that calls it recomputes when either changes.
   */
  private partAvailability(componentId: string): { stashCount: number; priceText: string | null; unavailable: boolean } {
    if (isStarterPart(componentId)) return { stashCount: 0, priceText: null, unavailable: false };
    const stashCount = this.workshopStore.partStash()[componentId] ?? 0;
    if (stashCount > 0) return { stashCount, priceText: null, unavailable: false };
    const cost = this.partFabrication.getCost(componentId);
    return {
      stashCount: 0,
      priceText: cost ? formatCostShort(cost) : null,
      unavailable: !this.partFabrication.canFabricate(componentId)
    };
  }

  /**
   * Active bay ID as its own computed. WHY: computed signals notify only when the value changes,
   * so edits that replace the drone object (renames, AI module, role) keep the open slot.
   */
  private readonly activeShurikenId = computed(() => this.activeShuriken()?.id);

  /** Which part slot is expanded; resets when the player switches bays so a stale list never shows. */
  readonly openSlot = linkedSignal<string | undefined, PartSlotKey | null>({
    source: this.activeShurikenId,
    computation: () => null,
  });

  /**
   * View model for every part slot. Deltas are computed only for the open slot: each option
   * needs a full `calculateStats` pass on a hypothetical build, and closed slots show none.
   */
  readonly partSlots = computed(() => {
    const shuriken = this.activeShuriken();
    const equippedStats = this.activeShurikenStats();
    const openSlot = this.openSlot();
    if (!shuriken || !equippedStats) return [];
    const fleet = this.workshopStore.availableShurikens();

    return PART_SLOTS.map((slot) => {
      const equipped = shuriken[slot.key];
      const isOpen = openSlot === slot.key;
      const candidates: ({ id: string; name: string } | null)[] = [
        ...(slot.allowsNone ? [null] : []),
        ...this.getUnlocked(this.inventory[slot.inventoryKey] as { id: string; name: string }[], equipped?.id),
      ];
      const options: PartPickerOption[] = isOpen
        ? candidates.map((candidate) => {
            const candidateBuild = { ...shuriken, [slot.key]: candidate } as Shuriken;
            const candidateFleet = fleet.map((drone) => (drone.id === shuriken.id ? candidateBuild : drone));
            const candidateStats = this.statsService.calculateStats(candidateBuild, { fleet: candidateFleet });
            const isEquippedOption = (candidate?.id ?? null) === (equipped?.id ?? null);
            const availability = candidate ? this.partAvailability(candidate.id) : null;
            return {
              id: candidate?.id ?? '',
              name: candidate?.name ?? 'None',
              isEquipped: isEquippedOption,
              stashCount: availability?.stashCount,
              priceText: availability?.priceText,
              unavailable: !isEquippedOption && !!availability?.unavailable,
              deltas: computeStatDeltas(equippedStats, candidateStats),
              breaksBuild: equippedStats.isDeployable && !candidateStats.isDeployable,
            };
          })
        : [];
      return {
        key: slot.key,
        slotId: slot.slotId,
        label: slot.label,
        equippedName: equipped?.name ?? 'None',
        expanded: isOpen,
        options,
      };
    });
  });

  /** Opens a slot's part list, closing any other, or closes it when tapped again. */
  toggleSlot(slot: PartSlotKey): void {
    this.openSlot.update((current) => (current === slot ? null : slot));
  }

  /**
   * Equips the chosen part and closes the list. WHY close: the Stats panel and the slot header
   * now show the result, and a collapsed list keeps the phone layout short.
   */
  equipPart(shurikenId: string, slot: PartSlotKey, componentId: string): void {
    const definition = PART_SLOTS.find((candidate) => candidate.key === slot)!;
    const component = componentId === ''
      ? null
      : (this.inventory[definition.inventoryKey] as { id: string }[]).find((item) => item.id === componentId);
    if (component !== undefined && (component !== null || definition.allowsNone)) {
      this.partFabrication.equipOrFabricate(shurikenId, slot, component as Shuriken[PartSlotKey]);
    }
    this.openSlot.set(null);
  }

  /** Equips a canonical Chassis Form Design from the visual 5-chassis card strip. */
  selectFormDesign(shurikenId: string, form: FormDesign): void {
    this.partFabrication.equipOrFabricate(shurikenId, 'formDesign', form);
  }

  /** Supports WAI-ARIA arrow/Home/End navigation across unlocked chassis radio cards. */
  onChassisKeydown(event: KeyboardEvent, shurikenId: string, currentIndex: number): void {
    const cards = this.chassisCards();
    const unlockedIndices = cards
      .map((card, index) => (card.isUnlocked && !card.unavailable ? index : -1))
      .filter((index) => index >= 0);
    if (unlockedIndices.length === 0) return;

    const currentPos = unlockedIndices.indexOf(currentIndex);
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = unlockedIndices[(currentPos + 1) % unlockedIndices.length];
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = unlockedIndices[(currentPos - 1 + unlockedIndices.length) % unlockedIndices.length];
    } else if (event.key === 'Home') {
      targetIndex = unlockedIndices[0];
    } else if (event.key === 'End') {
      targetIndex = unlockedIndices[unlockedIndices.length - 1];
    }
    if (targetIndex === null) return;

    event.preventDefault();
    this.selectFormDesign(shurikenId, cards[targetIndex].form);
    const radios = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[targetIndex]?.focus();
  }

  rename(id: string, newName: string): void {
    const trimmed = newName.trim();
    if (trimmed) {
      this.workshopStore.renameShuriken(id, trimmed);
    }
    const inputEl = this.nameInput()?.nativeElement;
    if (inputEl) {
      inputEl.value = trimmed || this.activeShuriken()?.name || '';
    }
  }

  private getUnlocked<T extends { id: string }>(items: T[], currentId?: string): T[] {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    return items.filter(
      (item) => unlockedIds.includes(item.id) || (currentId && item.id === currentId)
    );
  }
}
