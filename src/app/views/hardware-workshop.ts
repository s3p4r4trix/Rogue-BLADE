import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  viewChild
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { SquadBayControls } from '../components/squad-bay-controls';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CyberOption, Shuriken } from '../models/hardware-model';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-hardware-workshop',
  standalone: true,
  imports: [CommonModule, RouterLink, DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls],
  template: `
    <div class="min-h-screen text-blue-300 p-4 sm:p-6 font-mono">
      <div class="max-w-7xl mx-auto space-y-6">
        <!-- Header -->
        <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-blue-800 pb-3">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="text-blue-400 border border-blue-800 hover:bg-blue-900/50 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold tracking-widest text-blue-400">
                HARDWARE // WORKSHOP
              </h1>
              <p class="text-xs text-blue-600">Squad Drone Assembly &amp; Tuning</p>
            </div>
          </div>

          <div class="flex flex-wrap gap-2">
            <button (click)="programInRogueOS()"
                    class="bg-green-900/30 border border-green-600 text-green-300 hover:bg-green-800/50 px-4 py-2 text-xs uppercase font-bold min-h-[40px]">
              ROGUE OS
            </button>
            <button (click)="deploy()"
                    [disabled]="!isDeployable()"
                    class="bg-red-900/30 border border-red-600 text-red-300 hover:bg-red-800/50 px-4 py-2 text-xs uppercase font-bold disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px]">
              {{ isDeployable() ? 'LIBERATION STRIKE' : 'BUILD INVALID' }}
            </button>
          </div>
        </header>

        <app-squad-bay-controls />

        @if (activeShuriken(); as shuriken) {
          <section class="bg-[#030014]/95 border border-blue-900/50 p-4 sm:p-6 space-y-6 neuro-panel">
            <!-- Drone Name & Unlock Counter -->
            <div class="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 border-b border-blue-900/50 pb-4">
              <div class="flex items-center gap-2 flex-1 max-w-md">
                <input type="text"
                       [value]="shuriken.name"
                       #nameInput
                       (keyup.enter)="rename(shuriken.id, nameInput.value)"
                       class="bg-black border border-blue-700 text-blue-200 px-3 py-2 flex-1 text-sm outline-none focus:border-blue-400 min-h-[40px]">
                <button (click)="rename(shuriken.id, nameInput.value)"
                        class="bg-blue-900/50 border border-blue-600 text-blue-300 hover:bg-blue-800 px-3 py-2 uppercase text-xs font-bold min-h-[40px]">
                  Rename
                </button>
              </div>
              <div class="text-xs text-blue-400">
                Unlocked Components: <span class="font-bold text-white">{{ unlockedCount() }}</span>
              </div>
            </div>

            <!-- Live 3D Turntable Preview -->
            <app-drone-turntable [shuriken]="shuriken" />

            <!-- Hardware Loadout Grid -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div class="bg-blue-900/10 border border-blue-600/50 p-3 md:col-span-2 lg:col-span-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">
                  Chassis Form Design
                </label>
                <select class="cyber-native-select"
                        [value]="shuriken.formDesign?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'formDesign', $event, inventory.formDesigns)">
                  @for (opt of formDesignOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.formDesign?.id">{{ opt.label }}</option>
                  }
                </select>
                <p class="text-xs text-blue-500 mt-1">{{ shuriken.formDesign?.description }}</p>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Engine</label>
                <select class="cyber-native-select"
                        [value]="shuriken.engine?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'engine', $event, inventory.engines)">
                  @for (opt of engineOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.engine?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Hull Plate</label>
                <select class="cyber-native-select"
                        [value]="shuriken.hull?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'hull', $event, inventory.hulls)">
                  @for (opt of hullOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.hull?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Blade Edge</label>
                <select class="cyber-native-select"
                        [value]="shuriken.blade?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'blade', $event, inventory.blades)">
                  @for (opt of bladeOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.blade?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Energy Cell</label>
                <select class="cyber-native-select"
                        [value]="shuriken.energyCell?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'energyCell', $event, inventory.energyCells)">
                  @for (opt of energyCellOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.energyCell?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Reactor</label>
                <select class="cyber-native-select"
                        [value]="shuriken.reactor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'reactor', $event, inventory.reactors)">
                  @for (opt of reactorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.reactor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Processor</label>
                <select class="cyber-native-select"
                        [value]="shuriken.processor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'processor', $event, inventory.processors)">
                  @for (opt of processorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.processor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Sensor Array</label>
                <select class="cyber-native-select"
                        [value]="shuriken.sensor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'sensor', $event, inventory.sensors)">
                  @for (opt of sensorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.sensor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-blue-900/40 p-3">
                <label class="block text-xs text-blue-400 uppercase font-bold mb-1">Shield Generator</label>
                <select class="cyber-native-select"
                        [value]="shuriken.shield?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'shield', $event, inventory.shields)">
                  @for (opt of shieldOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === (shuriken.shield?.id || '')">{{ opt.label }}</option>
                  }
                </select>
              </div>
            </div>

            <!-- Diagnostics -->
            @if (activeShurikenStats(); as stats) {
              <app-drone-diagnostics-panel [stats]="stats" [shuriken]="shuriken" />
            }
          </section>
        }
      </div>
    </div>
  `,
  styles: [`
    .cyber-native-select {
      @apply w-full bg-black border border-blue-900/60 text-blue-200 px-3 py-2 text-sm font-bold outline-none min-h-[42px];
    }
    .cyber-native-select:focus {
      @apply border-blue-400;
    }
    .cyber-native-select option {
      @apply bg-[#030014] text-blue-200;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HardwareWorkshop {
  readonly workshopStore = inject(WorkshopStore);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly router = inject(Router);

  readonly inventory = HARDWARE_INVENTORY;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  readonly unlockedCount = computed(() => this.workshopStore.unlockedComponentIds().length);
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

  /** Fleet-level deployability invariant to which bay tab is currently inspected. */
  readonly isDeployable = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    return fleet.some(
      (shuriken) => this.statsService.calculateStats(shuriken, { fleet }).isDeployable
    );
  });

  readonly formDesignOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.formDesigns, this.activeShuriken()?.formDesign?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly engineOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.engines, this.activeShuriken()?.engine?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly hullOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.hulls, this.activeShuriken()?.hull?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly energyCellOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.energyCells, this.activeShuriken()?.energyCell?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly reactorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.reactors, this.activeShuriken()?.reactor?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly processorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.processors, this.activeShuriken()?.processor?.id).map((c) => ({
      value: c.id,
      label: `${c.name} (Slots: ${c.routineCapacity})`
    }))
  );

  readonly bladeOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.blades, this.activeShuriken()?.blade?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly sensorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.sensors, this.activeShuriken()?.sensor?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly shieldOptions = computed<CyberOption[]>(() => {
    const unlocked = this.getUnlocked(this.inventory.shields, this.activeShuriken()?.shield?.id).map(
      (c) => ({ value: c.id, label: `${c.name} (+${c.shieldCapacity})` })
    );
    return [{ value: '', label: 'NONE [OFFLINE]' }, ...unlocked];
  });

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

  programInRogueOS(): void {
    this.router.navigate(['/routine']);
  }

  deploy(): void {
    this.router.navigate(['/liberation']);
  }

  onNativeSwap<K extends keyof Shuriken>(
    shurikenId: string,
    slot: K,
    event: Event,
    category: { id: string }[]
  ): void {
    const componentId = (event.target as HTMLSelectElement).value;
    if (componentId === '') {
      this.workshopStore.equipComponent(shurikenId, slot, null as Shuriken[K]);
      return;
    }
    const component = category.find((item) => item.id === componentId);
    if (component) {
      this.workshopStore.equipComponent(shurikenId, slot, component as Shuriken[K]);
    }
  }

  private getUnlocked<T extends { id: string }>(items: T[], currentId?: string): T[] {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    return items.filter(
      (item) => unlockedIds.includes(item.id) || (currentId && item.id === currentId)
    );
  }
}
