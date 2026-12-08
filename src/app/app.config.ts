import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // 'computed' restores the exact history position when a guard cancels a Back navigation
    // (the strike-report leave confirmation). The default 'replace' duplicates the current entry,
    // so a second Back press after "Stay and fight" would silently do nothing.
    provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' }))
  ],
};
