import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Shared room page header: plain room name, the in-world location name as a small eyebrow, and
 * one sentence telling the player what the room is for. Optional actions are projected on the
 * right. WHY: each room previously hand-built its own header with jargon subtitles and
 * different cross-links; navigation now lives in the top bar / tab bar, so the header only has
 * to orient the player.
 */
@Component({
  selector: 'app-page-header',
  standalone: true,
  template: `
    <header class="sx-page-header flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <p class="sx-label text-[rgb(var(--sx-accent))]/80">{{ eyebrow() }}</p>
        <h1 class="mt-1 text-2xl sm:text-3xl font-bold text-white">{{ title() }}</h1>
        <p class="mt-1 text-sm text-slate-300 max-w-2xl">{{ summary() }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <ng-content />
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeader {
  // Optional with empty defaults: every caller passes static strings, and required inputs set
  // from static attributes trip NG0950 under the JIT TestBed compiler used by the view specs.
  readonly title = input('');
  readonly eyebrow = input('');
  readonly summary = input('');
}
