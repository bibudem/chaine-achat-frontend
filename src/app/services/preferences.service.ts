import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

/**
 * Préférences d'affichage liées au compte (routes/preferences.js, table
 * tbl_preferences_utilisateur) — ex. colonnes de Rechercher. Copie locale dans le
 * navigateur : sert de repli si le serveur ne répond pas (ex. table pas encore créée),
 * sans jamais bloquer l'affichage.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly baseUrl = `${environment.apiUrl}/preferences`;

  constructor(private http: HttpClient) {}

  private cleLocale(cle: string): string {
    return `pref-${sessionStorage.getItem('courrielAdmin') || 'default'}-${cle}`;
  }

  private lireLocal<T>(cle: string): T | null {
    try { const v = localStorage.getItem(this.cleLocale(cle)); return v ? JSON.parse(v) as T : null; } catch { return null; }
  }

  private ecrireLocal(cle: string, valeur: unknown): void {
    try {
      if (valeur == null) localStorage.removeItem(this.cleLocale(cle));
      else localStorage.setItem(this.cleLocale(cle), JSON.stringify(valeur));
    } catch { /* stockage indisponible */ }
  }

  /** Préférence du compte ; à défaut (erreur serveur), la copie locale. */
  lire<T>(cle: string): Observable<T | null> {
    return this.http.get<{ success: boolean; data: T | null }>(`${this.baseUrl}/${cle}`).pipe(
      map(res => {
        const v = res?.data ?? null;
        const local = this.lireLocal<T>(cle);
        if (v == null && local != null) { this.ecrire(cle, local); return local; }
        this.ecrireLocal(cle, v);
        return v;
      }),
      catchError(() => of(this.lireLocal<T>(cle)))
    );
  }

  /** Enregistre (copie locale immédiate, puis serveur ; un échec serveur est silencieux). */
  ecrire(cle: string, valeur: unknown): void {
    this.ecrireLocal(cle, valeur);
    this.http.put(`${this.baseUrl}/${cle}`, { valeur }).pipe(catchError(() => of(null))).subscribe();
  }
}
