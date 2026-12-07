import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-hub',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="min-h-screen text-gray-300 p-4 sm:p-6 font-mono">
      <div class="max-w-5xl mx-auto space-y-6">
        <header class="border-b-2 border-green-800 pb-3">
          <h1 class="text-2xl sm:text-3xl font-bold tracking-widest text-green-400">
            RESISTANCE HQ
          </h1>
          <p class="text-xs text-green-600 uppercase mt-1">
            Substrata Workshop // Solo Auto-Battler MVP
          </p>
        </header>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <a routerLink="/routine"
             class="block bg-[#030014]/95 border border-green-800 hover:border-green-400 p-5 transition-colors neuro-panel space-y-2">
            <h2 class="text-lg font-bold text-green-400">&gt; ROGUE OS</h2>
            <p class="text-xs sm:text-sm text-gray-400">
              Program IF-THEN Gambit priority logic controlling autonomous combat behavior.
            </p>
            <div class="text-xs text-green-500 font-bold uppercase pt-1">Status: Online</div>
          </a>

          <a routerLink="/hardware"
             class="block bg-[#030014]/95 border border-blue-800 hover:border-blue-400 p-5 transition-colors neuro-panel space-y-2">
            <h2 class="text-lg font-bold text-blue-400">&gt; HARDWARE WORKSHOP</h2>
            <p class="text-xs sm:text-sm text-gray-400">
              Swap Chassis Forms, Engines, Hulls, Sensors, Blades, and Shields.
            </p>
            <div class="text-xs text-blue-400 font-bold uppercase pt-1">Status: Ready</div>
          </a>

          <a routerLink="/genesis"
             class="block bg-[#030014]/95 border border-purple-800 hover:border-purple-400 p-5 transition-colors neuro-panel space-y-2">
            <h2 class="text-lg font-bold text-purple-400">&gt; GENESIS CHAMBER</h2>
            <p class="text-xs sm:text-sm text-gray-400">
              Spend Credits, Polymer, and Scrap to unlock Tier I-III drone hardware.
            </p>
            <div class="text-xs text-purple-400 font-bold uppercase pt-1">Status: Decoding Node Ready</div>
          </a>

          <a routerLink="/liberation"
             class="block bg-[#030014]/95 border border-red-800 hover:border-red-400 p-5 transition-colors neuro-panel space-y-2">
            <h2 class="text-lg font-bold text-red-400">&gt; LIBERATION STRIKE</h2>
            <p class="text-xs sm:text-sm text-gray-400">
              Deploy your programmed Shuriken against Zenith patrols and collect salvage.
            </p>
            <div class="text-xs text-red-400 font-bold uppercase pt-1">Threat: Active</div>
          </a>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Hub {}
