import { AfterViewInit, Directive, ElementRef, HostBinding, HostListener, Input, NgZone, OnDestroy } from '@angular/core';

/**
 * Infobulle du projet, appliquée à tout élément qui a un attribut title (title="…" ou
 * [title]="…") : remplace la petite infobulle grise du navigateur par une infobulle aux
 * couleurs du projet (fond bleu marine, flèche), affichée sous l'élément (ou au-dessus s'il
 * manque de place) après un court délai, au survol ou au focus clavier.
 *
 * - Ajoutée au <body> en position fixe : jamais coupée par un tableau, une carte ou un panneau
 *   à défilement (overflow).
 * - L'attribut title natif est retiré (pas de double infobulle). Un élément sans texte visible
 *   (bouton en icône seule) reçoit le libellé en aria-label, pour les lecteurs d'écran.
 * - Rien sur écran tactile (pas de survol) ; masquée au clic, au défilement et à Échap.
 * - Exclus : iframe et abbr, dont le title a un rôle d'accessibilité propre.
 *
 * Style : .infobulle-flottante dans styles.css.
 */
@Directive({ selector: '[title]:not(iframe):not(abbr)' })
export class InfobulleDirective implements AfterViewInit, OnDestroy {
  private texte = '';
  /** Contenu de l'élément rendu (texte interpolé compris) : nécessaire pour savoir s'il a un texte visible. */
  private pret = false;
  private bulle: HTMLElement | null = null;
  private minuterie?: ReturnType<typeof setTimeout>;
  private ariaAjoute = false;
  private static readonly DELAI_MS = 300;
  private static readonly MARGE = 8;
  private static readonly tactile = typeof window !== 'undefined' && !!window.matchMedia
    && window.matchMedia('(hover: none)').matches;

  constructor(private el: ElementRef<HTMLElement>, private zone: NgZone) {}

  @Input() set title(v: string | null | undefined) {
    this.texte = (v ?? '').toString().trim();
    if (this.pret) this.majAria();
    if (this.bulle) {
      if (this.texte) { this.bulle.querySelector('.infobulle-flottante__texte')!.textContent = this.texte; this.positionner(); }
      else this.masquer();
    }
  }

  /** Pas d'infobulle native en double. */
  @HostBinding('attr.title') get titleNatif(): null { return null; }

  /** Bouton/lien sans texte visible : le libellé devient son nom accessible. */
  private majAria(): void {
    const h = this.el.nativeElement;
    if (this.ariaAjoute) { h.removeAttribute('aria-label'); this.ariaAjoute = false; }
    if (this.texte && !h.hasAttribute('aria-label') && !(h.textContent || '').trim()) {
      h.setAttribute('aria-label', this.texte);
      this.ariaAjoute = true;
    }
  }

  @HostListener('mouseenter')
  surEntree(): void { this.planifier(); }

  @HostListener('focusin', ['$event'])
  surFocus(e: FocusEvent): void {
    // Focus clavier seulement (pas au clic de souris)
    const cible = e.target as HTMLElement;
    if (cible?.matches?.(':focus-visible')) this.planifier();
  }

  @HostListener('mouseleave') @HostListener('focusout') @HostListener('mousedown')
  @HostListener('document:keydown.escape')
  surSortie(): void { this.masquer(); }

  private planifier(): void {
    if (!this.texte || InfobulleDirective.tactile || this.bulle) return;
    clearTimeout(this.minuterie);
    this.minuterie = setTimeout(() => this.afficher(), InfobulleDirective.DELAI_MS);
  }

  private afficher(): void {
    if (!this.texte || !this.el.nativeElement.isConnected) return;
    // Menu ouvert par ce bouton : l'infobulle le recouvrirait.
    if (this.el.nativeElement.getAttribute('aria-expanded') === 'true') return;
    const b = document.createElement('div');
    b.className = 'infobulle-flottante';
    b.setAttribute('role', 'tooltip');
    const t = document.createElement('span');
    t.className = 'infobulle-flottante__texte';
    t.textContent = this.texte;
    b.appendChild(t);
    document.body.appendChild(b);
    this.bulle = b;
    this.positionner();
    requestAnimationFrame(() => b.classList.add('infobulle-flottante--visible'));
    // Défilement ou redimensionnement : position périmée → on masque (hors zone Angular).
    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.surDefilement, true);
      window.addEventListener('resize', this.surDefilement);
    });
  }

  private surDefilement = () => this.masquer();

  private positionner(): void {
    const b = this.bulle;
    if (!b) return;
    const r = this.el.nativeElement.getBoundingClientRect();
    const m = InfobulleDirective.MARGE;
    const lb = b.offsetWidth, hb = b.offsetHeight;
    const enDessous = r.bottom + m + hb <= window.innerHeight || r.top - m - hb < 0;
    const top = enDessous ? r.bottom + m : r.top - m - hb;
    const centre = r.left + r.width / 2;
    const left = Math.min(Math.max(centre - lb / 2, m), window.innerWidth - lb - m);
    b.style.top = `${Math.round(top)}px`;
    b.style.left = `${Math.round(left)}px`;
    b.classList.toggle('infobulle-flottante--dessus', !enDessous);
    // Flèche toujours pointée vers le centre de l'élément, même si la bulle est décalée.
    b.style.setProperty('--fleche-x', `${Math.round(Math.min(Math.max(centre - left, 12), lb - 12))}px`);
  }

  private masquer(): void {
    clearTimeout(this.minuterie);
    if (!this.bulle) return;
    this.bulle.remove();
    this.bulle = null;
    window.removeEventListener('scroll', this.surDefilement, true);
    window.removeEventListener('resize', this.surDefilement);
  }

  ngAfterViewInit(): void { this.pret = true; this.majAria(); }

  ngOnDestroy(): void { this.masquer(); }
}
