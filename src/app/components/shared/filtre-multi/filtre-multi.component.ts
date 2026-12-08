import { contientRecherche } from '../../../lib/Recherche';
import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output } from '@angular/core';

export interface OptionFiltre { value: string; label: string; }

/**
 * Filtre à choix multiples de la barre de filtres (Rechercher) : bouton au style
 * .filterbar__select, menu de cases à cocher, recherche si la liste est longue.
 * Sélection vide = aucun filtre. Se ferme au clic en dehors (sans bloquer la propagation,
 * pour que les autres menus de la barre se ferment aussi).
 */
@Component({
  selector: 'app-filtre-multi',
  templateUrl: './filtre-multi.component.html',
  styleUrls: ['./filtre-multi.component.css']
})
export class FiltreMultiComponent implements OnChanges {
  /** Libellé affiché quand rien n'est coché (ex. « Type », « Bibliothèque »). */
  @Input() libelle = '';
  /** Valeurs simples ou paires valeur/libellé. */
  @Input() options: (string | OptionFiltre)[] = [];
  @Input() selection: string[] = [];
  /** Nombre d'options à partir duquel la zone de recherche apparaît. */
  @Input() rechercheDes = 8;
  @Input() placeholderRecherche = '';
  @Input() libelleVider = 'Tout désélectionner';
  @Input() libelleAucun = 'Aucun résultat';
  @Output() selectionChange = new EventEmitter<string[]>();

  ouvert = false;
  recherche = '';
  /** Options normalisées, recalculées seulement quand options ou sélection changent : des
   *  objets neufs à chaque détection recréaient les cases du menu, et un clic tombé entre deux
   *  détections (survol d'une infobulle, réponse HTTP) était perdu. */
  toutes: OptionFiltre[] = [];

  constructor(private el: ElementRef<HTMLElement>) {}

  @HostListener('document:click', ['$event'])
  surClicDocument(e: MouseEvent): void {
    if (this.ouvert && !this.el.nativeElement.contains(e.target as Node)) this.ouvert = false;
  }

  @HostListener('keydown.escape')
  surEchap(): void { this.ouvert = false; }

  /** Plus les valeurs cochées absentes de la liste (ex. favori ancien). */
  ngOnChanges(): void {
    const opts = (this.options || []).map(o => typeof o === 'string' ? { value: o, label: o } : o);
    const sel = this.selection || [];
    const manquantes = sel.filter(v => !opts.some(o => o.value === v)).map(v => ({ value: v, label: v }));
    this.toutes = [...manquantes, ...opts];
  }

  parValeur(_: number, o: OptionFiltre): string { return o.value; }

  get filtrees(): OptionFiltre[] {
    const q = this.recherche.trim();
    return q ? this.toutes.filter(o => contientRecherche(o.label, q)) : this.toutes;
  }

  get avecRecherche(): boolean { return this.toutes.length >= this.rechercheDes; }

  private libelleDe(v: string): string {
    return this.toutes.find(o => o.value === v)?.label ?? v;
  }

  /** Texte du bouton : libellé, la valeur choisie, ou « Libellé (n) ». */
  get resume(): string {
    const n = this.selection.length;
    return n === 0 ? this.libelle : n === 1 ? this.libelleDe(this.selection[0]) : `${this.libelle} (${n})`;
  }

  /** Infobulle : toutes les valeurs cochées. */
  get infobulle(): string {
    return this.selection.length ? this.selection.map(v => this.libelleDe(v)).join('\n') : this.libelle;
  }

  estCoche(v: string): boolean { return this.selection.includes(v); }

  basculer(v: string, coche: boolean): void {
    const suivante = coche ? [...this.selection, v] : this.selection.filter(x => x !== v);
    this.selectionChange.emit(suivante);
  }

  vider(): void {
    this.selectionChange.emit([]);
  }
}
