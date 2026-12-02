import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';
import { recupererSessionPartagee } from './app/lib/SessionPartagee';

if (environment.production) {
  enableProdMode();
}

// Nouvel onglet (lien ouvert par clic droit / Ctrl+clic) : session reprise d'un onglet déjà
// connecté avant le démarrage, pour ne pas redemander la connexion (voir SessionPartagee.ts).
recupererSessionPartagee()
  .then(() => platformBrowserDynamic().bootstrapModule(AppModule))
  .catch(err => console.error(err));
