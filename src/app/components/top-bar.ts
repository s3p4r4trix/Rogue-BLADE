import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PlayerStore } from '../services/player.store';

@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <header class="sticky top-0 z-50 w-full bg-[#040a0e]/92 backdrop-blur-sm px-3 sm:px-6 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.55)] bg-[linear-gradient(90deg,rgba(52,211,153,0.75),rgba(34,211,238,0.25)_55%,transparent)] bg-[length:100%_1px] bg-bottom bg-no-repeat">
      <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <a routerLink="/hub" class="sx-title text-emerald-400 hover:text-emerald-300 font-black tracking-[0.28em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:text-emerald-200">
          ROGUE:BLADE
        </a>

        <div class="flex items-center gap-1.5 sm:gap-2.5 flex-wrap">
          <div class="sx-chip border-emerald-800/70 bg-black/60 text-amber-400 gap-1" title="Credits">
            <span class="text-emerald-300/55 font-semibold">CR:</span>
            <span class="sx-readout text-amber-300">{{ playerStore.resources().credits | number }}</span>
          </div>
          <div class="sx-chip border-emerald-800/70 bg-black/60 text-cyan-400 gap-1" title="Polymer">
            <span class="text-emerald-300/55 font-semibold">PLY:</span>
            <span class="sx-readout text-cyan-300">{{ playerStore.resources().polymer | number }}</span>
          </div>
          <div class="sx-chip border-emerald-800/70 bg-black/60 text-orange-400 gap-1" title="Scrap">
            <span class="text-emerald-300/55 font-semibold">SCR:</span>
            <span class="sx-readout text-orange-300">{{ playerStore.resources().scrap | number }}</span>
          </div>

          <a routerLink="/settings"
             class="sx-btn bg-black/60 border border-emerald-800/70 hover:border-cyan-400 text-emerald-100 hover:text-cyan-100 px-2.5 py-1.5 inline-flex items-center gap-1.5 min-h-[36px]">
            <span class="text-cyan-400">⚙</span>
            <span class="hidden sm:inline">SETTINGS</span>
          </a>
        </div>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TopBar {
  readonly playerStore = inject(PlayerStore);
}
