import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { ReponsesService } from '../services/reponses.service';
import { formulaireTypeIcon, formulaireTypeLabel, lienNouveauFormulaire, LienNouveauFormulaire } from '../lib/ListeChoixOptions';
import { FILTRE_EN_ATTENTE_ACQ } from '../lib/DemandeStatut';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css']
})
export class HeaderComponent implements OnInit, OnDestroy {
  currentDate   = new Date();
  isProduction  = environment.production;
  currentLang: string = localStorage.getItem('lang') ?? 'fr';

  pendingCount    = 0;
  /** « Tout voir » : Rechercher filtré comme la carte « En attente » du tableau de bord. */
  readonly filtreEnAttente = FILTRE_EN_ATTENTE_ACQ;

  pendingReponses: { id: number; type_formulaire: string; usager_nom: string; dateA: string; source: 'reponse' | 'import' | 'reponse-created'; item_id: number | null; notifType: 'biblio' | 'acq' }[] = [];
  notifOpen       = false;
  formsOpen       = false;
  userOpen        = false;

  /** Menu Formulaires : liens calculés à l'ouverture (profil courant), objets stables pour
   *  [routerLink]/[queryParams]. */
  formsGroupes: { label: string; formulaires: { lien: LienNouveauFormulaire; libelle: string; icone: string; classe: string }[] }[] = [];
  private static readonly MENU_FORMULAIRES = [
    { label: 'Développement des collections', formulaires: [
      { type: 'Nouvel achat unique',  libelle: 'header.nouvel-achat',      icone: 'bi-cart-plus',      classe: 'preview-icon--achat' },
      { type: 'Nouvel abonnement',    libelle: 'header.nouvel-abonnement', icone: 'bi-newspaper',      classe: 'preview-icon--abonnement' },
      { type: 'Modification et CCOL', libelle: 'header.modification-ccol', icone: 'bi-pencil-square',  classe: 'preview-icon--ccol' },
    ] },
    { label: 'Acquisitions pour les usagers', formulaires: [
      { type: 'Requête ACQ Accessibilité',   libelle: 'header.accessibilite', icone: 'bi-universal-access', classe: 'preview-icon--accessibilite' },
      { type: "Suggestion d'achat - Usager", libelle: 'header.suggestion',    icone: 'bi-lightbulb',        classe: 'preview-icon--suggest' },
      { type: 'PEB Tipasa numérique',        libelle: 'header.peb-tipasa',    icone: 'bi-share',            classe: 'preview-icon--peb' },
    ] },
  ];

  private pollInterval: any;
  private refreshSub?: Subscription;

  get nomAdmin():    string { return sessionStorage.getItem('nomAdmin')    ?? ''; }
  get prenomAdmin(): string { return sessionStorage.getItem('prenomAdmin') ?? ''; }
  get groupeAdmin(): string { return sessionStorage.getItem('groupeAdmin') ?? ''; }

  constructor(
    public  authService: AuthService,
    private translate:   TranslateService,
    public  router:      Router,
    private reponsesService: ReponsesService
  ) {}

  ngOnInit(): void {
    this.translate.setDefaultLang('fr');
    this.translate.use(this.currentLang);
    if (this.authService.isGestion) {
      this.chargerPending();
      this.pollInterval = setInterval(() => this.chargerPending(), 60_000);
      this.refreshSub = this.reponsesService.pendingRefresh$.subscribe(
        () => this.chargerPending()
      );
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.pollInterval);
    this.refreshSub?.unsubscribe();
  }

  private chargerPending(): void {
    this.reponsesService.getPendingBib(5).subscribe({
      next: (res) => {
        this.pendingReponses = res.reponses
          .slice(0, 5)
          .map(r => ({ ...r, notifType: 'biblio' as const }));
        this.pendingCount = res.count;
      }
    });
  }

  toggleNotif(event: Event): void {
    event.stopPropagation();
    this.notifOpen = !this.notifOpen;
    this.formsOpen = false;
    this.userOpen  = false;
  }

  toggleForms(event: Event): void {
    event.stopPropagation();
    this.formsOpen = !this.formsOpen;
    if (this.formsOpen) {
      const canCreer = this.authService.canCreer;
      this.formsGroupes = HeaderComponent.MENU_FORMULAIRES.map(g => ({
        label: g.label,
        formulaires: g.formulaires.map(({ type, ...f }) => ({ ...f, lien: lienNouveauFormulaire(type, canCreer) })),
      }));
    }
    this.notifOpen = false;
    this.userOpen  = false;
  }

  toggleUser(event: Event): void {
    event.stopPropagation();
    this.userOpen  = !this.userOpen;
    this.notifOpen = false;
    this.formsOpen = false;
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.notifOpen = false;
    this.formsOpen = false;
    this.userOpen  = false;
  }

  voirTout(): void {
    this.notifOpen = false;
    this.router.navigate(['/reponses']);
  }

  ouvrirReponse(r: { id: number; source: 'reponse' | 'import' | 'reponse-created'; item_id: number | null; notifType: 'biblio' | 'acq' }): void {
    this.notifOpen = false;
    if (r.item_id) {
      this.router.navigate(['/statut-decision'], { queryParams: { item_id: r.item_id } });
    } else {
      this.router.navigate(['/statut-decision'], { queryParams: { id: r.id } });
    }
  }

  typeClass(type: string): string {
    const map: Record<string, string> = {
      'Nouvel achat unique':        'notif-type--achat',
      'Modification et CCOL':       'notif-type--ccol',
      'Nouvel abonnement':          'notif-type--abo',
      'PEB Tipasa numérique':       'notif-type--peb',
      'Requête ACQ Accessibilité':  'notif-type--acq',
    };
    return map[type] ?? 'notif-type--suggest';
  }

  typeIcon(type: string): string {
    return formulaireTypeIcon(type);
  }

  typeLabel(type: string): string {
    return formulaireTypeLabel(type);
  }

  formatDate(d: string): string {
    if (!d) return '';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  }

  toggleMinimize(): void {
    document.body.classList.toggle('sidebar-icon-only');
  }

  toggleSidebar(): void {
    const sidebar  = document.querySelector('.sidebar-offcanvas');
    const overlay  = document.getElementById('sidebarOverlay');
    if (sidebar) {
      const isOpen = sidebar.classList.toggle('active');
      overlay?.classList.toggle('active', isOpen);
      document.body.classList.toggle('sidebar-open', isOpen);
    }
  }

  logout(): void {
    this.authService.logout();
  }

  switchLanguage(language: string): void {
    this.currentLang = language;
    this.translate.use(language);
    localStorage.setItem('lang', language);
  }
}

