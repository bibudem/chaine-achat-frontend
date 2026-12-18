import { Directive, ElementRef, HostListener, Input, OnDestroy, OnInit } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Subject, Subscription, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

/**
 * Propose sous un champ texte les valeurs déjà enregistrées pour ce champ.
 * Usage : <input appSuggestionsSaisie="editeur">. Sans nom de champ, la directive ne fait rien.
 * Champs disponibles : CHAMPS_SUGGESTIONS (backend, controllers/items.js).
 */
@Directive({ selector: 'input[appSuggestionsSaisie]' })
export class SuggestionsSaisieDirective implements OnInit, OnDestroy {
  @Input('appSuggestionsSaisie') champ = '';

  private static compteur = 0;
  private static readonly cache = new Map<string, string[]>();
  private readonly liste = document.createElement('datalist');
  private readonly saisie$ = new Subject<string>();
  private abonnement?: Subscription;

  constructor(private el: ElementRef<HTMLInputElement>, private http: HttpClient) {}

  ngOnInit(): void {
    if (!this.champ) return;
    const input = this.el.nativeElement;
    this.liste.id = `suggestions-saisie-${++SuggestionsSaisieDirective.compteur}`;
    input.insertAdjacentElement('afterend', this.liste);
    input.setAttribute('list', this.liste.id);
    input.setAttribute('autocomplete', 'off');

    this.abonnement = this.saisie$.pipe(
      map(v => v.trim()),
      debounceTime(250),
      distinctUntilChanged(),
      switchMap(terme => this.chercher(terme)),
    ).subscribe(valeurs => this.afficher(valeurs));
  }

  @HostListener('input')
  onInput(): void {
    this.saisie$.next(this.el.nativeElement.value ?? '');
  }

  private chercher(terme: string) {
    if (terme.length < 2 || !this.champ) return of([] as string[]);
    const cle = `${this.champ}|${terme.toLowerCase()}`;
    const enCache = SuggestionsSaisieDirective.cache.get(cle);
    if (enCache) return of(enCache);
    const params = new HttpParams().set('champ', this.champ).set('q', terme);
    return this.http.get<{ data?: string[] }>(`${environment.apiUrl}/items/suggestions`, { params }).pipe(
      map(res => Array.isArray(res?.data) ? res.data.filter(v => typeof v === 'string') : []),
      map(valeurs => { SuggestionsSaisieDirective.cache.set(cle, valeurs); return valeurs; }),
      catchError(() => of([] as string[])),
    );
  }

  private afficher(valeurs: string[]): void {
    const actuel = this.el.nativeElement.value.trim();
    this.liste.replaceChildren(...valeurs
      .filter(v => v !== actuel)
      .map(v => { const o = document.createElement('option'); o.value = v; return o; }));
  }

  ngOnDestroy(): void {
    this.abonnement?.unsubscribe();
    this.liste.remove();
  }
}
