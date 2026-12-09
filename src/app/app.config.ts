import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import { routes } from './app.routes';
import { AmbientAudioService } from './services/ambient-audio.service';
import { UiAudioService } from './services/ui-audio.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // 'computed' restores the exact history position when a guard cancels a Back navigation
    // (the strike-report leave confirmation). The default 'replace' duplicates the current entry,
    // so a second Back press after "Stay and fight" would silently do nothing.
    provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
    // UI cues and ambient layers are app-wide: one click listener and one router-driven bed,
    // so no view needs audio wiring. Both stay silent until the first tap unlocks WebAudio.
    provideAppInitializer(() => {
      inject(UiAudioService).listen();
      inject(AmbientAudioService);
    })
  ],
};
