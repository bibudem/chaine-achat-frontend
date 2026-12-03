import { Component, OnInit, OnDestroy } from '@angular/core';
import { HomeService, DashboardStats, GraphData, Period, ApiResponse, AllHomeData } from '../../../services/home.service';
import { ConfigService } from '../../../services/config.service';
import { TauxDevisesService, TauxPeriode } from '../../../services/taux-devises.service';
import { DialogService } from '../../../services/dialog.service';
import { TranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { formulaireTypeLabel, formulaireTypeIcon, ListeChoixOptions, formulaireTypeCouleur, FORMULAIRE_TYPE_DESCRIPTIONS, FORMULAIRE_TYPES_ORDRE, routeFormulaireUsager } from '../../../lib/ListeChoixOptions';
import { ReponsesService } from '../../../services/reponses.service';
import { ItemFormulaireService } from '../../../services/items-formulaire.service';
import { ACQ_STATUT_DEFAUT, ACQ_SUIVI_DEFAUT } from '../../../lib/DemandeStatut';
import { anneesDisponibles } from '../../../lib/AnneesDisponibles';

@Component({
  selector: 'app-accueil',
  templateUrl: './accueil.component.html',
  styleUrls: ['./accueil.component.css']
})


export class AccueilComponent implements OnInit, OnDestroy {

  /** Libellé court d'affichage pour un type de formulaire (légende, badges…). */
  readonly formulaireTypeLabel = formulaireTypeLabel;

  /* ─── Données ─── */
  dashboardStats: DashboardStats = this.defaultStats();
  graphData: GraphData | null = null;

  /* ─── États UI ─── */
  isLoadingDashboard = true;
  isLoadingGraphs    = true;
  hasError           = false;
  errorMessage       = '';

  /** « Total des demandes en attente » — même compteur que la cloche de notifications
   *  (reponsesService.getPendingBib), pas dashboardStats.totals.en_attente (qui est un
   *  compte différent : statut_acq = 'En attente' sur la période sélectionnée seulement). */
  totalEnAttente: number | null = null;
  isLoadingEnAttente = true;

  /** « Total demandes » — total RÉEL d'items dans le système, pas totals.total_items (qui
   *  est scopé à la période sélectionnée — voir models/home.js, CTE `filtered`). Chargé via
   *  la même liste que la page /items (limit=1, on ne veut que le count). */
  totalItemsSysteme: number | null = null;
  isLoadingTotalItems = true;

  /* ─── Panneau aide ─── */
  showHelpPanel = false;

  /* ─── Config ressources ACQ ─── */
  /** Ordre canonique d'affichage des devises (même ordre que le menu déroulant des
   *  formulaires) — utilisé pour trier les taux affichés dans le chip en lecture seule. */
  private readonly devisesOptions = new ListeChoixOptions().devisesOptions;

  deviseLabel(code: string): string {
    return this.devisesOptions.find(d => d.code === code)?.label ?? code;
  }

  /** Codes de devise présents dans la période affichée, triés selon l'ordre canonique. */
  devisesTriees(taux: Record<string, number> | undefined | null): string[] {
    if (!taux) return [];
    const ordre = this.devisesOptions.map(d => d.code);
    return Object.keys(taux).sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b));
  }

  acqConfig = {
    majDate:        '2 septembre 2025',
    repartitionUrl: ''
  };
  editConfig  = { ...this.acqConfig };
  editingCard: 'repartition' | null = null;
  isSavingConfig = false;

  /** Taux de change — lecture seule (voir Configuration > Taux de change pour la gestion). */
  tauxActuels: TauxPeriode | null = null;
  isLoadingTaux  = true;
  showTauxDetail = false;

  toggleTauxDetail(): void {
    this.showTauxDetail = !this.showTauxDetail;
  }

  formatDateTaux(d: string | undefined | null): string {
    if (!d) return '';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  /* ─── Subscriptions ─── */
  private subs = new Subscription();

  /* ─── Année sélectionnée ─── (filtre les panels d'activité — répartition par type, top
     demandeurs, par bibliothèque ; "all" = toutes années confondues. N'affecte pas les 4
     cartes du haut ni Par statut/suivi ACQ, toujours à jour — voir models/home.js).
     Défaut = année en cours plutôt que "all" : avec beaucoup de données, "all" force ces
     panels à scanner tout l'historique à chaque chargement du tableau de bord au lieu de
     l'année courante seule (index range scan sur date_creation). */
  readonly availableYears: number[] = anneesDisponibles();

  private _selectedPeriod: Period = String(this.availableYears[0] ?? 'all');

  get selectedPeriod(): Period { return this._selectedPeriod; }

  set selectedPeriod(value: Period) {
    if (value !== this._selectedPeriod) {
      this._selectedPeriod = value;
      this.loadAllData();
    }
  }

  /* ─── Utilitaires template ─── */
  readonly Math = Math;

  /* ─── Catalogue types (toutes périodes) ───
     Mêmes 2 groupes et le même regroupement que UsagerHomeComponent (accueil usager),
     pour que le catalogue admin corresponde à ce que l'usager voit. */
  readonly GROUPE_COLLECTIONS = 'Développement des collections';
  readonly GROUPE_USAGERS     = 'Acquisitions pour les usagers';

  readonly allTypes: string[] = [...FORMULAIRE_TYPES_ORDRE];

  private readonly typeGroupeMap: Record<string, string> = {
    'Nouvel achat unique':         this.GROUPE_COLLECTIONS,
    'Nouvel abonnement':           this.GROUPE_COLLECTIONS,
    'Modification et CCOL':        this.GROUPE_COLLECTIONS,
    'Requête ACQ Accessibilité':   this.GROUPE_USAGERS,
    "Suggestion d'achat - Usager": this.GROUPE_USAGERS,
    'PEB Tipasa numérique':        this.GROUPE_USAGERS,
  };

  readonly typeGroupes: { label: string; types: string[] }[] = [
    { label: this.GROUPE_COLLECTIONS, types: this.allTypes.filter(t => this.typeGroupeMap[t] === this.GROUPE_COLLECTIONS) },
    { label: this.GROUPE_USAGERS,     types: this.allTypes.filter(t => this.typeGroupeMap[t] === this.GROUPE_USAGERS) },
  ];

  /** Lien de chaque type du catalogue, calculé une fois (voir initLiensNouveau) : des objets
   *  stables, pour que [routerLink]/[queryParams] ne changent pas à chaque détection. */
  liensNouveau: Record<string, { route: string; params: Record<string, string> | null; titre: string }> = {};

  typeAllTimeCounts: Record<string, number> = {};
  isLoadingTypeCounts = true;

  /** Descriptions officielles (même source que l'accueil usager et les pages des formulaires). */
  readonly typeDescriptions = FORMULAIRE_TYPE_DESCRIPTIONS;

  readonly chartColors = {
    primary:   '#00407F',
    secondary: '#0057AC',
    success:   '#52B782',
    warning:   '#B72600',
    light:     '#CCE2F3',
    dark:      '#0B113A',
    gray:      '#607386'
  };

  constructor(
    private homeService: HomeService,
    private configService: ConfigService,
    private tauxDevisesService: TauxDevisesService,
    private dialog: DialogService,
    private translate: TranslateService,
    private router: Router,
    public authService: AuthService,
    private reponsesService: ReponsesService,
    private itemService: ItemFormulaireService
  ) {}

  ngOnInit(): void {
    this.initLiensNouveau();
    this.loadAcqConfig();
    this.loadTauxActuels();
    this.loadTypeCounts();

    // Même tableau de bord pour Admin/TDM/Employé/TechDoc — la vue « Mon activité » propre au
    // TDM vit maintenant dans le portail usager (voir usager-home.component.html), pas ici.
    this.loadAllData();
    this.loadTotalEnAttente();
    this.loadTotalItemsSysteme();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
     CHARGEMENT DES DONNÉES
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
  loadAllData(): void {
    this.subs.unsubscribe();
    this.subs = new Subscription();

    this.isLoadingDashboard = true;
    this.isLoadingGraphs    = true;
    this.hasError           = false;

    const sub = this.homeService.getAllHomeData(this._selectedPeriod).subscribe({
      next: (res: ApiResponse<AllHomeData>) => {
        // ── LOG DIAGNOSTIC ─────────────────────────────────────────────
        console.group('/home/all — réponse complète');
        console.log('res.success   :', res?.success);
        console.log('res.data      :', res?.data);
        console.log('dashboard     :', res?.data?.dashboard);
        console.log('dashboard.success:', res?.data?.dashboard?.success);
        console.log('dashboard.data   :', res?.data?.dashboard?.data);
        console.log('graph         :', res?.data?.graph);
        console.groupEnd();

        // ── Dashboard ──────────────────────────────────────────────────
        const dashboard = res?.data?.dashboard;

        if (!dashboard) {
          this.hasError     = true;
          this.errorMessage = 'Réponse dashboard absente — vérifiez le backend /home/all';
          this.isLoadingDashboard = false;
          this.isLoadingGraphs    = false;
          return;
        }

        // Le backend peut retourner success:false avec un message d'erreur
        if (!dashboard.success) {
          this.hasError     = true;
          this.errorMessage = dashboard.message || dashboard.error || 'Erreur backend dashboard';
          this.isLoadingDashboard = false;
          this.isLoadingGraphs    = false;
          return;
        }

        if (dashboard.data) {
          this.dashboardStats = dashboard.data;
          console.log('dashboardStats:', this.dashboardStats);
        }

        // ── Graph ──────────────────────────────────────────────────────
        const graph = res?.data?.graph;
        if (graph?.success && graph.data) {
          this.graphData = graph.data;
        }

        this.isLoadingDashboard = false;
        this.isLoadingGraphs    = false;
      },
      error: (err) => {
        console.error('❌ Erreur HTTP /home/all:', err);
        this.handleError(err.message || 'Erreur de connexion au serveur');
      }
    });

    this.subs.add(sub);
  }

  refreshData(): void {
    window.location.reload();
  }

  /** Tous les liens vers /items passent par ici : la liste repart de ces filtres seulement,
   *  sans reprendre ceux restés en session (le chiffre cliqué = le nombre de résultats). */
  private ouvrirListe(queryParams: Record<string, string | undefined> = {}): void {
    this.router.navigate(['/items'], { queryParams, state: { depuisTableauDeBord: true } });
  }

  /** « Voir tout » de Répartition par type : l'année sélectionnée. */
  navigateToToutesAnnee(): void {
    this.ouvrirListe({ annee: this.anneeQueryParam });
  }

  /** « Répartition par type » (byType) reflète l'année sélectionnée sur le tableau de
   *  bord — les liens vers la liste des items doivent porter le même filtre, sinon le
   *  nombre affiché ici ne correspond plus à ce qu'on voit en arrivant sur /items. */
  navigateToType(formulaire_type: string): void {
    this.ouvrirListe({ formulaire_type, annee: this.anneeQueryParam });
  }

  /** Carte « Demandes urgentes » → mêmes conditions que total_urgentes_attente
   *  (models/home.js) : soumise aux ACQ, Urgent, statut/suivi ACQ par défaut. Toutes années. */
  navigateToUrgentesEnAttente(): void {
    this.ouvrirListe({
      statut_bibliotheque: 'Soumettre aux ACQ', priorite_demande: 'Urgent',
      statut_acq: ACQ_STATUT_DEFAUT, suivi_acq: ACQ_SUIVI_DEFAUT
    });
  }

  /** « Top 5 demandeurs » → filtre sur le demandeur exact (pas la recherche libre, qui
   *  trouverait aussi le nom dans un titre ou un autre demandeur). */
  navigateToDemandeur(demandeur: string): void {
    this.ouvrirListe({ demandeur, annee: this.anneeQueryParam });
  }

  /** Catalogue « Types de formulaire » : Admin (canCreer) → nouvel item, type
   *  pré-sélectionné (item-formulaire, ?type=) ; autres profils → formulaire de ce type dans
   *  l'espace de dépôt. Liens réels : ouverture possible dans un nouvel onglet. */
  private initLiensNouveau(): void {
    for (const type of this.allTypes) {
      this.liensNouveau[type] = this.authService.canCreer
        ? { route: '/items/nouveau', params: { type }, titre: 'Nouveau · ' + formulaireTypeLabel(type) }
        : { route: routeFormulaireUsager(type), params: null, titre: 'Nouvelle demande · ' + formulaireTypeLabel(type) };
    }
  }

  /** undefined (pas de query param) quand "Toutes années" est sélectionné. */
  private get anneeQueryParam(): string | undefined {
    return this.selectedPeriod !== 'all' ? this.selectedPeriod : undefined;
  }

  /** « Par bibliothèque » (libraryStats) reflète aussi l'année sélectionnée — même raison
   *  que navigateToType. */
  navigateToBibliotheque(bibliotheque: string): void {
    this.ouvrirListe({ bibliotheque, annee: this.anneeQueryParam });
  }

  /** Carte « Demandes en attente » → mêmes conditions que la cloche de notifications
   *  (ReponsesModel.getPending) : soumise aux ACQ, statut/suivi ACQ par défaut. */
  navigateToEnAttente(): void {
    this.ouvrirListe({
      statut_bibliotheque: 'Soumettre aux ACQ', statut_acq: ACQ_STATUT_DEFAUT, suivi_acq: ACQ_SUIVI_DEFAUT
    });
  }

  /** Carte « Demandes traitées » → Statut ACQ = Complétée (total_traitees, models/home.js). */
  navigateToTraitees(): void {
    this.ouvrirListe({ statut_acq: 'Complétée' });
  }

  private loadTotalEnAttente(): void {
    this.isLoadingEnAttente = true;
    const sub = this.reponsesService.getPendingBib(1).subscribe({
      next:  res => { this.totalEnAttente = res.count; this.isLoadingEnAttente = false; },
      error: ()  => { this.totalEnAttente = null;       this.isLoadingEnAttente = false; }
    });
    this.subs.add(sub);
  }

  /** Carte « Total demandes » → liste des items, sans filtre. */
  navigateToItemsListe(): void {
    this.ouvrirListe();
  }

  private loadTotalItemsSysteme(): void {
    this.isLoadingTotalItems = true;
    const sub = this.itemService.getAll({ limit: 1 }).subscribe({
      next:  res => { this.totalItemsSysteme = res.total ?? 0; this.isLoadingTotalItems = false; },
      error: ()  => { this.totalItemsSysteme = null;           this.isLoadingTotalItems = false; }
    });
    this.subs.add(sub);
  }

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
     GETTERS SÉCURISÉS
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
  get totals()        { return this.dashboardStats.totals; }
  get byType()        { return this.dashboardStats.byType        ?? []; }
  get byPriority()    { return this.dashboardStats.byPriority    ?? []; }
  get topDemandeurs() { return this.dashboardStats.topDemandeurs ?? []; }
  get byStatutAcq()   { return this.dashboardStats.byStatutAcq   ?? []; }
  get bySuiviAcq()    { return this.dashboardStats.bySuiviAcq    ?? []; }
  get byMonth()       { return this.dashboardStats.byMonth       ?? []; }
  get libraryStats()  { return this.graphData?.libraryStats      ?? []; }

  /** Panel « Par statut/suivi ACQ » : bascule entre les deux répartitions (même donut). */
  acqBreakdownField: 'statut' | 'suivi' = 'statut';

  setAcqBreakdownField(field: 'statut' | 'suivi'): void {
    this.acqBreakdownField = field;
  }

  get acqBreakdownItems(): { label: string; count: number }[] {
    return this.acqBreakdownField === 'statut'
      ? this.byStatutAcq.map(s => ({ label: s.statut, count: s.count }))
      : this.bySuiviAcq.map(s => ({ label: s.suivi, count: s.count }));
  }

  /**
   * Retourne le count du top demandeur (pour l'axe des barres)
   * Sécurisé : retourne 1 si le tableau est vide pour éviter division par 0
   */
  get maxTopDemandeurCount(): number {
    return this.topDemandeurs.length > 0 ? this.topDemandeurs[0].count : 1;
  }

  get completionRate(): number {
    return this.calculatePercentage(this.totals.termines, this.totals.total_items);
  }

  get pendingRate(): number {
    return this.calculatePercentage(this.totals.en_attente, this.totals.total_items);
  }

  /* Dérivés de byPriority — badge secondaire de la carte "Demandes urgentes" (toutes
     priorités confondues, contrairement à totals.total_urgentes_attente ci-dessus). */
  get prioritaireCount(): number {
    return this.byPriority.find(p =>
      p.priorite?.toLowerCase().includes('prioritaire')
    )?.count ?? 0;
  }

  get periodLabel(): string {
    return this._selectedPeriod === 'all' ? 'Toutes années' : this._selectedPeriod;
  }

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
     HELPERS D'AFFICHAGE
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
  formatNumber(num: number): string {
    return num != null ? num.toLocaleString('fr-CA') : '0';
  }

  calculatePercentage(part: number, total: number): number {
    if (!total) return 0;
    return Math.round((part / total) * 100);
  }

  getBibColor(index: number): string {
    // #FFCA40 (doré/orangé) juste après #F04E24 (rouge-orangé) se confondait avec lui dans
    // les légendes à plusieurs catégories — remplacé par un jaune plus doux et net. Assez
    // saturé pour rester lisible utilisé comme couleur de texte (voir .bib-total).
    const colors = ['#0b113a', '#00407F', '#2380D1', '#246405', '#52B782', '#F04E24', '#EAB308'];
    return colors[index % colors.length];
  }

  /** Clé de couleur du type (classes tc-<clé> / tc-<clé>-bg, voir accueil.component.css) —
   *  associée au type lui-même, pas à sa position dans une liste. */
  getTypeColorKey(type: string): string {
    return formulaireTypeCouleur(type);
  }

  getTypeIcon(type: string): string {
    return 'bi ' + formulaireTypeIcon(type);
  }

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
     PRIVÉ
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
     CONFIG RESSOURCES ACQ
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
  private loadTypeCounts(): void {
    this.isLoadingTypeCounts = true;
    this.homeService.getTypeCounts().subscribe({
      next: (res) => {
        this.typeAllTimeCounts = {};
        if (res?.success && Array.isArray(res.data)) {
          res.data.forEach(row => {
            this.typeAllTimeCounts[row.formulaire_type] = row.count;
          });
        }
        this.isLoadingTypeCounts = false;
      },
      error: () => { this.isLoadingTypeCounts = false; }
    });
  }

  private loadAcqConfig(): void {
    this.configService.getConfig().subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const d = res.data;
          this.acqConfig.majDate        = d['acq_maj_date']        || this.acqConfig.majDate;
          this.acqConfig.repartitionUrl = d['acq_repartition_url'] || this.acqConfig.repartitionUrl;
        }
        this.editConfig = { ...this.acqConfig };
      },
      error: () => {
        this.editConfig = { ...this.acqConfig };
      }
    });
  }

  /** Taux de change en vigueur aujourd'hui (lecture seule) — ignore une période planifiée
   *  pour une date future. Gestion complète via Configuration > Taux de change. */
  private loadTauxActuels(): void {
    this.isLoadingTaux = true;
    this.tauxDevisesService.getActuelle().subscribe({
      next: (res) => {
        this.tauxActuels   = res.data ?? null;
        this.isLoadingTaux = false;
      },
      error: () => {
        this.tauxActuels   = null;
        this.isLoadingTaux = false;
      }
    });
  }

  openRepartition(event: MouseEvent): void {
    event.stopPropagation();
    if (this.acqConfig.repartitionUrl) {
      window.open(this.acqConfig.repartitionUrl, '_blank');
    }
  }

  startEdit(card: 'repartition'): void {
    this.editConfig  = { ...this.acqConfig };
    this.editingCard = card;
  }

  async saveConfig(): Promise<void> {
    const confirmed = await this.dialog.confirm(
      'Voulez-vous vraiment appliquer ces modifications ?',
      'Confirmer le changement'
    );
    if (!confirmed) return;

    const updates = [
      { cle: 'acq_maj_date',        valeur: this.editConfig.majDate },
      { cle: 'acq_repartition_url', valeur: this.editConfig.repartitionUrl }
    ];

    this.isSavingConfig = true;

    forkJoin(updates.map(u => this.configService.updateConfig(u.cle, u.valeur))).subscribe({
      next: () => {
        this.acqConfig      = { ...this.editConfig };
        this.editingCard    = null;
        this.isSavingConfig = false;
        this.dialog.showSuccess('Configuration mise à jour avec succès.');
      },
      error: () => {
        this.isSavingConfig = false;
        this.dialog.showError('Erreur lors de la mise à jour — veuillez réessayer.');
      }
    });
  }

  cancelEdit(): void {
    this.editingCard = null;
  }

  private handleError(message: string): void {
    this.hasError           = true;
    this.errorMessage       = message;
    this.isLoadingDashboard = false;
    this.isLoadingGraphs    = false;
    this.dashboardStats     = this.defaultStats();
  }

  private defaultStats(): DashboardStats {
    return {
      totals: {
        total_items:            0,
        unique_demandeurs:      0,
        items_last_7_days:      0,
        total_traitees:         0,
        total_urgentes_attente: 0,
        en_traitement:          0,
        termines:               0,
        en_attente:             0
      },
      byType:        [],
      byMonth:       [],
      byPriority:    [],
      byStatutAcq:   [],
      bySuiviAcq:    [],
      topDemandeurs: []
    };
  }

  generateAcqDonutGradient(): string {
    return this.buildDonutGradient(this.acqBreakdownItems, (item, index) => this.getBibColor(index));
  }

  private buildDonutGradient(items: { count: number }[], colorOf: (item: any, index: number) => string): string {
    if (!items?.length) return '#e7ebee';
    const total = items.reduce((sum, p) => sum + (p.count || 0), 0);
    if (!total) return '#e7ebee';

    let cumulative = 0;
    const segments = items.map((p, index) => {
      const percentage = (p.count || 0) / total * 100;
      const start = cumulative;
      cumulative += percentage;
      const end = index === items.length - 1 ? 100 : cumulative;
      return `${colorOf(p, index)} ${start}% ${end}%`;
    });

    return `conic-gradient(${segments.join(',')})`;
  }
}