import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CombatAudioService } from '../services/combat-audio.service';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ResearchService } from '../services/research.service';
import { WorkshopStore } from '../services/workshop.store';
import { clearAllSavedData } from '../utils/storage.utils';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen p-4 sm:p-6 text-blue-300 font-mono">
      <div class="max-w-5xl mx-auto space-y-6">
        <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-blue-800 pb-3">
          <div class="flex flex-wrap items-center gap-3">
            <button (click)="goBack()"
                    class="text-blue-400 border border-blue-800 hover:bg-blue-900/50 px-3 py-2 text-xs uppercase min-h-[40px]">
              &lt; BACK_TO_HUB
            </button>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold tracking-widest text-blue-400">
                SYSTEM SETTINGS
              </h1>
              <p class="text-xs text-blue-500 uppercase">Profile, Theme &amp; Save Data</p>
            </div>
          </div>
        </header>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="bg-[#030014]/95 border border-blue-900/50 p-5 neuro-panel space-y-3">
            <h2 class="text-base text-blue-400 font-bold border-b border-blue-900/50 pb-2">
              USER PROFILE
            </h2>
            <div class="flex justify-between items-center bg-blue-950/30 p-2.5 text-xs">
              <span class="text-blue-500">ID Alias</span>
              <span class="text-white font-bold">{{ playerStore.profile().username }}</span>
            </div>
            <div class="flex justify-between items-center bg-blue-950/30 p-2.5 text-xs">
              <span class="text-blue-500">Net Address</span>
              <span class="text-blue-200">{{ playerStore.profile().email }}</span>
            </div>
          </div>

          <div class="bg-[#030014]/95 border border-blue-900/50 p-5 neuro-panel space-y-3">
            <h2 class="text-base text-blue-400 font-bold border-b border-blue-900/50 pb-2">
              CAREER STATISTICS
            </h2>
            <div class="flex justify-between items-center bg-blue-950/30 p-2.5 text-xs">
              <span class="text-blue-500">Time Online</span>
              <span class="text-white">{{ playerStore.formattedPlayTime() }}</span>
            </div>
            <div class="flex justify-between items-center bg-blue-950/30 p-2.5 text-xs">
              <span class="text-green-400">Victories</span>
              <span class="text-green-300 font-bold">{{ playerStore.stats().successfulRuns }}</span>
            </div>
            <div class="flex justify-between items-center bg-blue-950/30 p-2.5 text-xs">
              <span class="text-red-400">Defeats</span>
              <span class="text-red-300 font-bold">{{ playerStore.stats().failedRuns }}</span>
            </div>
          </div>

          <div class="bg-[#030014]/95 border border-blue-900/50 p-5 md:col-span-2 neuro-panel space-y-4">
            <h2 class="text-base text-blue-400 font-bold border-b border-blue-900/50 pb-2">
              INTERFACE THEME
            </h2>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button (click)="setTheme('zenith')"
                      [ngClass]="playerStore.theme() === 'zenith' ? 'border-blue-400 bg-blue-900/50 text-white' : 'border-blue-900/50 text-blue-300'"
                      class="border p-4 text-left transition-colors min-h-[72px]">
                <div class="font-bold text-sm">ZENITH GLASS</div>
                <div class="text-xs opacity-80">Cool slate and cyan frost glow.</div>
              </button>

              <button (click)="setTheme('ripperdoc')"
                      [ngClass]="playerStore.theme() === 'ripperdoc' ? 'border-green-400 bg-green-900/40 text-white' : 'border-blue-900/50 text-green-400'"
                      class="border p-4 text-left transition-colors min-h-[72px]">
                <div class="font-bold text-sm">RIPPERDOC TERMINAL</div>
                <div class="text-xs opacity-80">High-contrast green CRT grid.</div>
              </button>

              <button (click)="setTheme('neuromancer')"
                      [ngClass]="playerStore.theme() === 'neuromancer' ? 'border-purple-400 bg-purple-900/40 text-white' : 'border-blue-900/50 text-purple-300'"
                      class="border p-4 text-left transition-colors min-h-[72px]">
                <div class="font-bold text-sm">NEUROMANCER DECK</div>
                <div class="text-xs opacity-80">Lightweight CSS cyber-grid &amp; glow.</div>
              </button>
            </div>
          </div>

          <div class="bg-[#030014]/95 border border-blue-900/50 p-5 md:col-span-2 neuro-panel space-y-4">
            <h2 class="text-base text-blue-400 font-bold border-b border-blue-900/50 pb-2">
              COMBAT AUDIO (PROCEDURAL SFX)
            </h2>
            <div class="flex flex-col sm:flex-row sm:items-center gap-4">
              <button (click)="toggleMute()"
                      data-testid="audio-mute-toggle"
                      class="px-4 py-2.5 border text-xs font-bold uppercase min-h-[42px] shrink-0"
                      [ngClass]="playerStore.audioMuted()
                        ? 'border-red-700 bg-red-950/40 text-red-300'
                        : 'border-cyan-600 bg-cyan-950/40 text-cyan-300'">
                {{ playerStore.audioMuted() ? 'AUDIO: MUTED' : 'AUDIO: ON' }}
              </button>

              <div class="flex-1 space-y-1">
                <div class="flex justify-between text-xs">
                  <label for="audio-volume-slider" class="text-blue-400 uppercase font-bold">
                    Master SFX Volume
                  </label>
                  <span data-testid="audio-volume-value" class="text-white font-bold">
                    {{ volumePercent() }}%
                  </span>
                </div>
                <input id="audio-volume-slider"
                       data-testid="audio-volume-slider"
                       type="range"
                       min="0"
                       max="100"
                       step="5"
                       [value]="volumePercent()"
                       (input)="onVolumeChange($event)"
                       class="w-full accent-cyan-400 cursor-pointer">
              </div>

              <button (click)="testAudio()"
                      data-testid="audio-test-button"
                      [disabled]="playerStore.audioMuted() || volumePercent() === 0"
                      class="px-4 py-2.5 border border-blue-700 text-blue-200 hover:bg-blue-900/40 disabled:opacity-40 text-xs font-bold uppercase min-h-[42px] shrink-0">
                TEST SFX
              </button>
            </div>
          </div>

          <div class="bg-[#030014]/95 border border-blue-900/50 p-5 md:col-span-2 neuro-panel space-y-3">
            <h2 class="text-base text-blue-400 font-bold border-b border-blue-900/50 pb-2">
              AUTO-SCRAP PROTOCOL
            </h2>
            <p class="text-xs text-blue-400">
              Automatically convert incoming Polymer loot into Scrap after each strike.
            </p>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button (click)="setAutoScrap(0)"
                      [ngClass]="playerStore.autoScrapTier() === 0 ? 'bg-blue-600 text-black' : 'bg-black/60 text-blue-300'"
                      class="border border-blue-800 p-3 text-xs font-bold uppercase min-h-[42px]">
                OFF
              </button>
              <button (click)="setAutoScrap(1)"
                      [ngClass]="playerStore.autoScrapTier() === 1 ? 'bg-blue-600 text-black' : 'bg-black/60 text-blue-300'"
                      class="border border-blue-800 p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER I (25%)
              </button>
              <button (click)="setAutoScrap(2)"
                      [ngClass]="playerStore.autoScrapTier() === 2 ? 'bg-blue-600 text-black' : 'bg-black/60 text-blue-300'"
                      class="border border-blue-800 p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER II (50%)
              </button>
              <button (click)="setAutoScrap(3)"
                      [ngClass]="playerStore.autoScrapTier() === 3 ? 'bg-blue-600 text-black' : 'bg-black/60 text-blue-300'"
                      class="border border-blue-800 p-3 text-xs font-bold uppercase min-h-[42px]">
                TIER III (75%)
              </button>
            </div>
          </div>

          <!-- Save Data Reset -->
          <div class="bg-[#030014]/95 border border-red-900/60 p-5 md:col-span-2 neuro-panel space-y-3">
            <h2 class="text-base text-red-400 font-bold border-b border-red-900/50 pb-2">
              SAVE DATA MANAGEMENT
            </h2>
            <p class="text-xs text-gray-300">
              Wipes resources, career runs, unlocked Genesis blueprints, and resets to the Starter Kit.
            </p>

            @if (!confirmReset()) {
              <button (click)="confirmReset.set(true)"
                      class="px-4 py-2.5 border border-red-700 text-red-300 hover:bg-red-900/40 text-xs font-bold uppercase min-h-[42px]">
                RESET SAVE DATA
              </button>
            } @else {
              <div class="flex flex-wrap items-center gap-3">
                <button (click)="performReset()"
                        class="px-4 py-2.5 bg-red-600 text-white hover:bg-red-500 text-xs font-bold uppercase min-h-[42px]">
                  CONFIRM FULL RESET
                </button>
                <button (click)="confirmReset.set(false)"
                        class="px-4 py-2.5 border border-gray-600 text-gray-300 hover:bg-gray-800 text-xs font-bold uppercase min-h-[42px]">
                  CANCEL
                </button>
              </div>
            }

            @if (resetCompleteMessage()) {
              <p class="text-xs text-green-400 font-bold">
                {{ resetCompleteMessage() }}
              </p>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Settings {
  private readonly router = inject(Router);
  readonly playerStore = inject(PlayerStore);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly researchService = inject(ResearchService);
  private readonly missionStore = inject(MissionStore);
  private readonly combatAudio = inject(CombatAudioService);

  readonly confirmReset = signal(false);
  readonly resetCompleteMessage = signal<string | null>(null);

  volumePercent(): number {
    return Math.round(this.playerStore.audioVolume() * 100);
  }

  toggleMute(): void {
    this.combatAudio.unlock();
    this.playerStore.setAudioMuted(!this.playerStore.audioMuted());
  }

  onVolumeChange(event: Event): void {
    const raw = parseInt((event.target as HTMLInputElement).value, 10);
    if (!Number.isNaN(raw)) {
      this.playerStore.setAudioVolume(raw / 100);
    }
  }

  testAudio(): void {
    this.combatAudio.unlock();
    this.combatAudio.playSfx('waveClear', 1.0, Date.now() + 1000);
  }

  goBack(): void {
    this.router.navigate(['/hub']);
  }

  setTheme(theme: 'zenith' | 'ripperdoc' | 'neuromancer'): void {
    this.playerStore.setTheme(theme);
  }

  setAutoScrap(tier: number): void {
    this.playerStore.setAutoScrapTier(tier);
  }

  performReset(): void {
    clearAllSavedData();
    this.playerStore.resetProgress();
    this.workshopStore.resetWorkshop();
    this.researchService.resetProjects();
    this.missionStore.refreshContracts();
    this.confirmReset.set(false);
    this.resetCompleteMessage.set('Save data reset to Starter Kit.');
  }
}
