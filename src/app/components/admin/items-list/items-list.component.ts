import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { Item, ItemFormulaireService, ApiResponse } from '../../../services/items-formulaire.service';
import { ListeChoixOptions, formulaireTypeLabel, FORMATS } from '../../../lib/ListeChoixOptions';
import { DialogService } from '../../../services/dialog.service';
import { AuthService } from '../../../services/auth.service';
import { ReponsesService } from '../../../services/reponses.service';
import { BibliothequesService } from '../../../services/bibliotheques.service';
import { FondsBudgetairesService } from '../../../services/fonds-budgetaires.service';
import { TranslateService } from '@ngx-translate/core';

interface FavoriFilter {
  nom: string;
  searchTerm: string;
  // Listes (choix multiples) ; ancien format (une seule valeur, texte) accepté à la relecture
  // — voir versListe.
  selectedFormulaireType: string[] | string;
  selectedBibliotheque: string[] | string;
  /** Ancien format (un seul fonds, texte libre) accepté à la relecture — voir versListeFonds. */
  selectedFonds: string[] | string;
  selectedPrecision?: string[] | string;
  selectedCategorieDocument?: string[] | string;
  selectedTypeMonographie?: string[] | string;
  selectedStatutAcq: string[] | string;
  selectedSuiviAcq: string[] | string;
  selectedAnnee: string;
  selectedPriorite: string[] | string;
  selectedStatutBib?: string;
  selectedDemandeur?: string;
  selectedNoteDtdm?: FiltreTdm;
  selectedNoteInterneDtdm?: FiltreTdm;
  selectedCatalogue?: FiltreTdm;
  selectedCreationNotice?: '' | 'oui' | 'non';
}

/** Champs TDM (Numéro OCLC, Note interne, Suivi Catalogage) : vide ou rempli. */
type FiltreTdm = '' | 'vide' | 'rempli';

@Component({
  selector: 'app-items-list',
  templateUrl: './items-list.component.html',
  styleUrls: ['./items-list.component.css']
})
export class ItemsListComponent implements OnInit, OnDestroy {
  pagedItems: Item[] = [];
  total     = 0;
  loading   = false;

  searchTerm             = '';
  // Filtres à choix multiples (liste vide = tous) — voir FiltreMultiComponent.
  selectedBibliotheque: string[]   = [];
  selectedStatutBib      = '';
  selectedStatutAcq: string[]      = [];
  selectedSuiviAcq: string[]       = [];
  selectedFormulaireType: string[] = [];
  /** Fonds choisis dans le filtre à choix multiples (vide = tous). */
  selectedFonds: string[] = [];
  selectedPriorite: string[] = [];
  /** Précision de la demande (Modification et CCOL). */
  selectedPrecision: string[] = [];
  /** Type de document (tbl_items.categorie_document). */
  selectedCategorieDocument: string[] = [];
  /** Type de monographie (Nouvel abonnement, Nouvel achat unique, Requête ACQ). */
  selectedTypeMonographie: string[] = [];
  /** Année de date_creation ('' = toutes années). Pas de contrôle de filtre dédié dans la
   *  barre (jugé pas nécessaire ici) — comme selectedStatutBib, activé uniquement via le
   *  query param annee=YYYY (voir « Répartition par type », accueil.component.ts). */
  selectedAnnee           = '';
  /** Filtre "Voir les items importés" depuis le résultat/registre d'un import en lot —
   *  transmis en query param (import_log_id), pas de contrôle dédié dans la barre de
   *  filtres (voir import.component.ts, voirItemsImportes()). */
  selectedImportLogId     = '';
  /** Demandeur exact (lien « Top demandeurs » du tableau de bord). Comme Statut bibliothèque
   *  et Année, sans contrôle dans la barre : affiché en pastille amovible sous la barre. */
  selectedDemandeur       = '';
  /** Filtres TDM (menu « TDM » de la barre). */
  selectedNoteDtdm: FiltreTdm        = '';
  selectedNoteInterneDtdm: FiltreTdm = '';
  selectedCatalogue: FiltreTdm       = '';
  /** Création de notice TDM (tbl_items.creation_notice_dtdm). */
  selectedCreationNotice: '' | 'oui' | 'non' = '';
  tdmOuvert = false;

  favoris:          FavoriFilter[] = [];
  showFavorisPanel  = false;
  savingFavori      = false;
  nouveauFavoriNom  = '';

  private get STORAGE_KEY(): string {
    const user = sessionStorage.getItem('courrielAdmin') || 'default';
    return `items-list-favoris-${user}`;
  }

  private readonly FILTER_STATE_KEY = 'items-list-filter-state';

  /** Appelé au clic sur les liens d'actions (Consulter, Décision ACQ, Modifier) : filtres
   *  retrouvés au retour sur Rechercher. */
  saveFilterState(): void {
    sessionStorage.setItem(this.FILTER_STATE_KEY, JSON.stringify({
      searchTerm:             this.searchTerm,
      selectedBibliotheque:   this.selectedBibliotheque,
      selectedStatutBib:      this.selectedStatutBib,
      selectedStatutAcq:      this.selectedStatutAcq,
      selectedSuiviAcq:       this.selectedSuiviAcq,
      selectedFormulaireType: this.selectedFormulaireType,
      selectedFonds:          this.selectedFonds,
      selectedPrecision:      this.selectedPrecision,
      selectedCategorieDocument: this.selectedCategorieDocument,
      selectedTypeMonographie:   this.selectedTypeMonographie,
      selectedAnnee:          this.selectedAnnee,
      selectedPriorite:       this.selectedPriorite,
      selectedDemandeur:      this.selectedDemandeur,
      selectedNoteDtdm:        this.selectedNoteDtdm,
      selectedNoteInterneDtdm: this.selectedNoteInterneDtdm,
      selectedCatalogue:       this.selectedCatalogue,
      selectedCreationNotice:  this.selectedCreationNotice,
      currentPage:            this.currentPage,
      sortColumn:             this.sortColumn,
      sortDirection:          this.sortDirection,
    }));
  }

  /** Retourne false s'il n'y avait aucun état en session. */
  private restoreFilterState(): boolean {
    try {
      const stored = sessionStorage.getItem(this.FILTER_STATE_KEY);
      if (!stored) return false;
      const s = JSON.parse(stored);
      this.searchTerm             = s.searchTerm             ?? '';
      this.selectedBibliotheque   = this.versListe(s.selectedBibliotheque);
      this.selectedStatutBib      = s.selectedStatutBib      ?? '';
      this.selectedStatutAcq      = this.versListe(s.selectedStatutAcq);
      this.selectedSuiviAcq       = this.versListe(s.selectedSuiviAcq);
      this.selectedFormulaireType = this.versListe(s.selectedFormulaireType);
      this.selectedFonds          = this.versListeFonds(s.selectedFonds);
      this.selectedPrecision      = this.versListe(s.selectedPrecision);
      this.selectedCategorieDocument = this.versListe(s.selectedCategorieDocument);
      this.selectedTypeMonographie   = this.versListe(s.selectedTypeMonographie);
      this.selectedAnnee          = s.selectedAnnee          ?? '';
      this.selectedPriorite       = this.versListe(s.selectedPriorite);
      this.selectedDemandeur      = s.selectedDemandeur      ?? '';
      this.selectedNoteDtdm        = s.selectedNoteDtdm        ?? '';
      this.selectedNoteInterneDtdm = s.selectedNoteInterneDtdm ?? '';
      this.selectedCatalogue       = s.selectedCatalogue       ?? '';
      this.selectedCreationNotice  = s.selectedCreationNotice  ?? '';
      this.currentPage            = s.currentPage            ?? 1;
      this.sortColumn             = s.sortColumn             ?? 'defaut';
      this.sortDirection          = s.sortDirection          ?? 'desc';
    } catch { /* état corrompu, on ignore */ }
    return true;
  }

  @HostListener('document:click')
  onDocumentClick(): void { this.showFavorisPanel = false; this.tdmOuvert = false; }

  get activeFiltersCount(): number {
    return [
      this.searchTerm,
      this.selectedFormulaireType.length,
      this.selectedBibliotheque.length,
      this.selectedStatutAcq.length,
      this.selectedSuiviAcq.length,
      this.selectedFonds.length,
      this.filtrePrecisionVisible && this.selectedPrecision.length,
      this.selectedCategorieDocument.length,
      this.filtreTypeMonographieVisible && this.selectedTypeMonographie.length,
      this.selectedAnnee,
      this.selectedPriorite.length,
      this.selectedStatutBib,
      this.selectedDemandeur,
      this.selectedNoteDtdm,
      this.selectedNoteInterneDtdm,
      this.selectedCatalogue,
      this.selectedCreationNotice,
      this.selectedImportLogId
    ].filter(v => !!v).length;
  }

  /** Nombre de filtres TDM actifs (libellé du menu « TDM »). */
  get tdmFiltresActifs(): number {
    const noteInterne = this.authService.isTdm ? '' : this.selectedNoteInterneDtdm;
    return [this.selectedCreationNotice, this.selectedNoteDtdm, noteInterne, this.selectedCatalogue].filter(v => !!v).length;
  }

  /** Filtres sans contrôle dans la barre (posés par un lien du tableau de bord ou un
   *  favori) : affichés en pastilles amovibles pour que la liste reste explicable. */
  get filtresSansControle(): { cle: 'statutBib' | 'annee' | 'demandeur'; libelle: string; valeur: string }[] {
    const f: { cle: 'statutBib' | 'annee' | 'demandeur'; libelle: string; valeur: string }[] = [];
    if (this.selectedStatutBib) f.push({ cle: 'statutBib', libelle: 'items.filtre-statut-bib', valeur: this.selectedStatutBib });
    if (this.selectedAnnee)     f.push({ cle: 'annee',     libelle: 'items.filtre-annee',      valeur: this.selectedAnnee });
    if (this.selectedDemandeur) f.push({ cle: 'demandeur', libelle: 'items.filtre-demandeur',  valeur: this.selectedDemandeur });
    return f;
  }

  retirerFiltre(cle: 'statutBib' | 'annee' | 'demandeur'): void {
    if (cle === 'statutBib') this.selectedStatutBib = '';
    if (cle === 'annee')     this.selectedAnnee     = '';
    if (cle === 'demandeur') this.selectedDemandeur = '';
    this.onFilterChange();
  }

  currentPage  = 1;
  itemsPerPage = 25;
  totalPages   = 0;

  /** 'defaut' : tri multi-critères côté serveur (demandes soumises aux ACQ non traitées en
   *  premier, par priorité puis date la plus récente — voir controllers/items.js,
   *  isDefaultSort) — remplacé par un tri simple dès qu'on clique un en-tête (sortBy()). */
  sortColumn: string = 'defaut';
  sortDirection: 'asc' | 'desc' = 'desc';

  decisionMessage: { type: 'success' | 'danger' | 'warning'; texte: string } | null = null;
  options = new ListeChoixOptions();
  /** Libellé court d'affichage pour un type de formulaire. */
  readonly formulaireTypeLabel = formulaireTypeLabel;

  /** Types de monographie proposés dans le filtre : union des listes des formulaires
   *  (sous-types Monographie, « Série » du Nouvel abonnement, liste de la Requête ACQ
   *  Accessibilité — voir item-formulaire). */
  readonly typesMonographie: string[] = [...new Set([
    ...this.options.typesMonographieAbonnement,
    ...this.options.typesMonographieAccessibilite,
  ])];

  /** Chargée dynamiquement — voir Configuration > Bibliothèques. */
  bibliotheques: string[] = [];

  /** Codes des fonds — voir Configuration > Fonds budgétaires. */
  fondsOptions: string[] = [];

  // Items présents dans la cloche de notifications (statut biblio "Soumettre aux ACQ" +
  // décision ACQ encore en attente) — sert à mettre en évidence leur ID dans la liste.
  pendingItemIds = new Set<number>();

  private searchSubject = new Subject<string>();
  private subs = new Subscription();

  constructor(
    private itemService:     ItemFormulaireService,
    private router:          Router,
    private route:           ActivatedRoute,
    private dialogService:   DialogService,
    public  authService:     AuthService,
    private reponsesService: ReponsesService,
    private bibliothequesService: BibliothequesService,
    private fondsService: FondsBudgetairesService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || []).map(b => b.nom);
    });
    this.fondsService.getAll().subscribe(res => {
      this.fondsOptions = (res.data || []).map(f => f.code).sort();
    });

    this.lireDecisionParams();
    const etatRestaure = this.restoreFilterState();
    if (this.authService.isTdm) this.selectedNoteInterneDtdm = '';

    // Raccourcis depuis le tableau de bord admin (catalogue de types, Répartition par type,
    // carte Demandes en attente) — vue déterministe : on repart des autres filtres à vide
    // pour ne pas mélanger avec un filtrage oublié en session (l'état sauvegardé n'est pas
    // perdu, seulement pas appliqué cette fois-ci), puis on applique réellement les filtres
    // transmis pour qu'ils apparaissent dans la barre (pas de drapeau caché).
    const typeParam         = this.route.snapshot.queryParamMap.get('formulaire_type');
    const anneeParam        = this.route.snapshot.queryParamMap.get('annee');
    const statutAcqParam    = this.route.snapshot.queryParamMap.get('statut_acq');
    const suiviAcqParam     = this.route.snapshot.queryParamMap.get('suivi_acq');
    const bibliothequeParam = this.route.snapshot.queryParamMap.get('bibliotheque');
    const prioriteParam     = this.route.snapshot.queryParamMap.get('priorite_demande');
    const searchParam       = this.route.snapshot.queryParamMap.get('search');
    const importLogIdParam  = this.route.snapshot.queryParamMap.get('import_log_id');
    const statutBibParam    = this.route.snapshot.queryParamMap.get('statut_bibliotheque');
    const demandeurParam    = this.route.snapshot.queryParamMap.get('demandeur');
    // Lien du tableau de bord sans paramètre (« Total demandes ») : liste sans filtre.
    const depuisTableauDeBord = !!history.state?.depuisTableauDeBord;
    // Consommé une seule fois : un retour arrière ne réinitialise pas les filtres modifiés.
    if (depuisTableauDeBord) history.replaceState({ ...history.state, depuisTableauDeBord: false }, '');
    if (depuisTableauDeBord || typeParam || anneeParam || statutAcqParam || suiviAcqParam || bibliothequeParam
        || prioriteParam || searchParam || importLogIdParam || statutBibParam || demandeurParam) {
      this.searchTerm             = searchParam       ?? '';
      this.selectedBibliotheque   = this.versListe(bibliothequeParam);
      this.selectedStatutBib      = statutBibParam    ?? '';
      this.selectedDemandeur      = demandeurParam    ?? '';
      this.selectedNoteDtdm        = '';
      this.selectedNoteInterneDtdm = '';
      this.selectedCatalogue       = '';
      this.selectedCreationNotice  = '';
      this.sortColumn             = 'defaut';
      this.sortDirection          = 'desc';
      this.selectedFormulaireType = this.versListe(typeParam);
      this.selectedFonds          = [];
      this.selectedPrecision      = [];
      this.selectedCategorieDocument = [];
      this.selectedTypeMonographie   = [];
      this.selectedAnnee          = anneeParam        ?? '';
      this.selectedStatutAcq      = this.versListe(statutAcqParam);
      this.selectedSuiviAcq       = this.versListe(suiviAcqParam);
      this.selectedPriorite       = this.versListe(prioriteParam);
      this.selectedImportLogId    = importLogIdParam  ?? '';
      this.currentPage            = 1;
      // Tri par défaut = « non traitées d'abord » : pour les demandes complétées (tuile
      // « Demandes traitées »), plus récentes modifiées en premier.
      if (statutAcqParam === 'Complétée') { this.sortColumn = 'date_modification'; this.sortDirection = 'desc'; }
    } else if (!etatRestaure && this.authService.isTdm) {
      // Profil TDM, première arrivée dans la session : items avec notice requise (filtre
      // visible dans le menu TDM, modifiable).
      this.selectedCreationNotice = 'oui';
    }

    this.subs.add(
      this.searchSubject.pipe(debounceTime(300), distinctUntilChanged())
        .subscribe(() => { this.currentPage = 1; this.loadItems(); })
    );
    this.loadItems();
    this.loadFavoris();

    this.chargerPendingIds();
    this.subs.add(
      this.reponsesService.pendingRefresh$.subscribe(() => this.chargerPendingIds())
    );
  }

  private chargerPendingIds(): void {
    this.reponsesService.getPendingBib(20).subscribe({
      next: (res) => {
        this.pendingItemIds = new Set(
          (res.reponses || [])
            .map(r => r.item_id)
            .filter((id): id is number => id != null)
        );
      },
      error: (err) => console.error('Erreur chargement notifications en attente', err)
    });
  }

  isPending(item: Item): boolean {
    return !!item.item_id && this.pendingItemIds.has(item.item_id);
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  loadItems(): void {
    this.loading = true;
    const offset = (this.currentPage - 1) * this.itemsPerPage;

    this.itemService.getAll({
      limit:                 this.itemsPerPage,
      offset,
      search:                this.searchTerm             || undefined,
      bibliotheque:          this.selectedBibliotheque,
      // statut = Statut ACQ (controllers/items.js : statut_acq ou ancien statut_bibliotheque
      // de même valeur) ; statut_bibliotheque = filtre exact distinct.
      statut:                this.selectedStatutAcq,
      statut_bibliotheque:   this.selectedStatutBib      || undefined,
      demandeur:             this.selectedDemandeur      || undefined,
      note_dtdm:             this.selectedNoteDtdm        || undefined,
      // Filtre Note interne : Admin seulement (retiré du profil TDM, affiché en colonne)
      note_interne_dtdm:     (!this.authService.isTdm && this.selectedNoteInterneDtdm) || undefined,
      catalogue:             this.selectedCatalogue       || undefined,
      creation_notice_dtdm:  this.selectedCreationNotice ? this.selectedCreationNotice === 'oui' : undefined,
      suivi_acq:             this.selectedSuiviAcq,
      formulaire_type:       this.selectedFormulaireType,
      fonds_budgetaire:      this.selectedFonds.join(',') || undefined,
      precision_demande:     this.filtrePrecisionVisible ? this.selectedPrecision : undefined,
      categorie_document:    this.selectedCategorieDocument,
      type_monographie:      this.filtreTypeMonographieVisible ? this.selectedTypeMonographie : undefined,
      annee:                 this.selectedAnnee          || undefined,
      priorite_demande:      this.selectedPriorite,
      import_log_id:         this.selectedImportLogId    || undefined,
      sort:                  this.sortColumn,
      order:                 this.sortDirection
    }).subscribe({
      next: (res: ApiResponse<Item[]>) => {
        this.pagedItems = Array.isArray(res.data) ? res.data : [];
        this.total      = res.total ?? 0;
        this.totalPages = res.pagination?.totalPages ?? Math.ceil(this.total / this.itemsPerPage);
        this.loading    = false;
      },
      error: (err) => {
        console.error('Erreur chargement items', err);
        this.pagedItems = [];
        this.total      = 0;
        this.totalPages = 0;
        this.loading    = false;
      }
    });
  }

  private lireDecisionParams(): void {
    const decision = this.route.snapshot.queryParamMap.get('decision');
    const ref      = this.route.snapshot.queryParamMap.get('ref');

    if (decision === 'approuve') {
      this.decisionMessage = { type: 'success', texte: `✅ La demande #${ref} a été approuvée et ajoutée à la liste des items.` };
    } else if (decision === 'refuse') {
      this.decisionMessage = { type: 'danger',  texte: `❌ La demande #${ref} a été refusée. L'usager a été notifié par courriel.` };
    } else if (decision === 'erreur') {
      this.decisionMessage = { type: 'warning', texte: `⚠️ Une erreur s'est produite lors du traitement de la demande #${ref}.` };
    }
  }

  sortBy(column: string): void {
    if (this.sortColumn === column) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortColumn    = column;
      this.sortDirection = 'asc';
    }
    this.currentPage = 1;
    this.loadItems();
  }

  getSortIcon(column: string): string {
    if (this.sortColumn !== column) return 'bi-arrow-down-up opacity-50';
    return this.sortDirection === 'asc' ? 'bi-arrow-up' : 'bi-arrow-down';
  }

  onSearch(): void {
    this.searchSubject.next(this.searchTerm);
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.loadItems();
  }

  /** Précision de la demande : champ propre à Modification et CCOL — son filtre n'apparaît
   *  que lorsque ce type est le seul sélectionné (avec d'autres types, il écarterait tous
   *  les items de ces autres types). */
  get filtrePrecisionVisible(): boolean {
    return this.selectedFormulaireType.length === 1 && this.selectedFormulaireType[0] === 'Modification et CCOL';
  }

  /** Changement de type : la précision ne s'applique plus si Modification et CCOL n'est plus le seul type. */
  onTypeChange(): void {
    if (!this.filtrePrecisionVisible) this.selectedPrecision = [];
    this.onFilterChange();
  }

  /** Type de monographie : son filtre n'apparaît que lorsque Type de document = Monographie (seul). */
  get filtreTypeMonographieVisible(): boolean {
    return this.selectedCategorieDocument.length === 1 && this.selectedCategorieDocument[0] === 'Monographie';
  }

  /** Changement de Type de document : le type de monographie ne s'applique plus hors Monographie. */
  onCategorieDocumentChange(): void {
    if (!this.filtreTypeMonographieVisible) this.selectedTypeMonographie = [];
    this.onFilterChange();
  }

  resetFilters(): void {
    this.searchTerm             = '';
    this.selectedBibliotheque   = [];
    this.selectedStatutBib      = '';
    this.selectedStatutAcq      = [];
    this.selectedSuiviAcq       = [];
    this.selectedFormulaireType = [];
    this.selectedFonds          = [];
    this.selectedPrecision      = [];
    this.selectedCategorieDocument = [];
    this.selectedTypeMonographie   = [];
    this.selectedAnnee          = '';
    this.selectedPriorite       = [];
    this.selectedDemandeur      = '';
    this.selectedNoteDtdm        = '';
    this.selectedNoteInterneDtdm = '';
    this.selectedCatalogue       = '';
    this.selectedCreationNotice  = '';
    this.selectedImportLogId    = '';
    this.sortColumn             = 'defaut';
    this.sortDirection          = 'desc';
    this.currentPage            = 1;
    sessionStorage.removeItem(this.FILTER_STATE_KEY);
    this.loadItems();
  }

  /** Retire uniquement le filtre "items importés" (bandeau dédié), sans toucher aux autres
   *  filtres actifs — voir selectedImportLogId. */
  clearImportFilter(): void {
    this.selectedImportLogId = '';
    this.currentPage         = 1;
    this.loadItems();
  }
  // ── Filtres à choix multiples ──────────────────────────────────

  /** Liste à partir d'une valeur enregistrée : ancien format (une seule valeur, texte) des
   *  favoris et de l'état de session, ou paramètre d'URL du tableau de bord. */
  private versListe(v: string[] | string | null | undefined): string[] {
    if (Array.isArray(v)) return v.filter(Boolean);
    return v ? [v] : [];
  }

  /** Fonds : accepte l'ancien format (texte libre, éventuellement séparé par des virgules). */
  private versListeFonds(v: string[] | string | null | undefined): string[] {
    if (Array.isArray(v)) return v;
    return (v || '').split(',').map(f => f.trim()).filter(Boolean);
  }

  loadFavoris(): void {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      this.favoris = stored ? JSON.parse(stored) : [];
    } catch { this.favoris = []; }
  }

  private saveFavorisToStorage(): void {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.favoris));
  }

  ajouterFavori(): void {
    const nom = this.nouveauFavoriNom.trim();
    if (!nom) return;
    this.favoris.push({
      nom,
      searchTerm:             this.searchTerm,
      selectedFormulaireType: [...this.selectedFormulaireType],
      selectedBibliotheque:   [...this.selectedBibliotheque],
      selectedFonds:          [...this.selectedFonds],
      selectedPrecision:      [...this.selectedPrecision],
      selectedCategorieDocument: [...this.selectedCategorieDocument],
      selectedTypeMonographie:   [...this.selectedTypeMonographie],
      selectedStatutAcq:      [...this.selectedStatutAcq],
      selectedSuiviAcq:       [...this.selectedSuiviAcq],
      selectedAnnee:          this.selectedAnnee,
      selectedPriorite:       [...this.selectedPriorite],
      selectedStatutBib:      this.selectedStatutBib,
      selectedDemandeur:      this.selectedDemandeur,
      selectedNoteDtdm:        this.selectedNoteDtdm,
      selectedNoteInterneDtdm: this.selectedNoteInterneDtdm,
      selectedCatalogue:       this.selectedCatalogue,
      selectedCreationNotice:  this.selectedCreationNotice,
    });
    this.saveFavorisToStorage();
    this.nouveauFavoriNom = '';
    this.savingFavori = false;
  }

  appliquerFavori(f: FavoriFilter): void {
    this.searchTerm             = f.searchTerm;
    this.selectedFormulaireType = this.versListe(f.selectedFormulaireType);
    this.selectedBibliotheque   = this.versListe(f.selectedBibliotheque);
    this.selectedFonds          = this.versListeFonds(f.selectedFonds);
    this.selectedPrecision      = this.versListe(f.selectedPrecision);
    this.selectedCategorieDocument = this.versListe(f.selectedCategorieDocument);
    this.selectedTypeMonographie   = this.versListe(f.selectedTypeMonographie);
    this.selectedStatutAcq      = this.versListe(f.selectedStatutAcq);
    this.selectedSuiviAcq       = this.versListe(f.selectedSuiviAcq);
    this.selectedAnnee          = f.selectedAnnee ?? '';
    this.selectedPriorite       = this.versListe(f.selectedPriorite);
    this.selectedStatutBib      = f.selectedStatutBib ?? '';
    this.selectedDemandeur      = f.selectedDemandeur ?? '';
    this.selectedNoteDtdm        = f.selectedNoteDtdm        ?? '';
    this.selectedNoteInterneDtdm = this.authService.isTdm ? '' : (f.selectedNoteInterneDtdm ?? '');
    this.selectedCatalogue       = f.selectedCatalogue       ?? '';
    this.selectedCreationNotice  = f.selectedCreationNotice  ?? '';
    this.currentPage            = 1;
    this.loadItems();
    this.showFavorisPanel = false;
  }

  supprimerFavori(index: number): void {
    this.favoris.splice(index, 1);
    this.saveFavorisToStorage();
  }

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  getLastItemIndex(): number {
    const offset = (this.currentPage - 1) * this.itemsPerPage;
    return Math.min(offset + this.itemsPerPage, this.total);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.loadItems();
  }

  trackByItemId(index: number, item: Item): number {
    return item.item_id || index;
  }

  formatDate(dateString?: string): string {
    if (!dateString) return 'Non spécifié';
    try {
      return new Date(dateString).toLocaleString('fr-CA', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch { return dateString; }
  }

  /** Colonne « Dern. mise à jour » : jour (ex. 25 nov. 2026) et heure (14 h 23) sur 2 lignes. */
  formatJour(dateString?: string): string {
    if (!dateString) return 'Non spécifié';
    const d = new Date(dateString);
    return isNaN(d.getTime()) ? dateString : d.toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  formatHeure(dateString?: string): string {
    if (!dateString) return '';
    const d = new Date(dateString);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
  }

  /** Statut Bibliothèque (onglet Recherche, code de couleur) : gris tant que la demande est
   *  encore en traitement en bibliothèque (l'équipe ACQ ne devrait pas la modifier), vert
   *  une fois réellement soumise aux ACQ. */
  getStatutBiblioBadgeClass(statut?: string | null): string {
    return statut === 'Soumettre aux ACQ' ? 'badge-statut-bib--soumis' : 'badge-statut-bib--saisie';
  }

  /** "Soumettre aux ACQ" (valeur stockée) s'affiche "Soumis aux ACQ" (onglet Recherche). */
  getStatutBiblioLabel(statut?: string | null): string {
    return statut === 'Soumettre aux ACQ' ? 'Soumis aux ACQ' : (statut || '—');
  }

  getDocumentCategory(category?: string): string {
    if (!category) return '';
    const abbreviations: { [key: string]: string } = {
      'Monographie': 'MONO', 'Périodique': 'PERIO',
      'Base de données': 'BD', 'Archives de périodiques': 'ARCH_PER',
      'Archives de monographies': 'ARCH_MONO'
    };
    return abbreviations[category] || category.substring(0, 4).toUpperCase();
  }

  /** Profil TDM : affiche la note interne TDM d'un item dans une boîte d'information. */
  voirNoteInterne(item: Item): void {
    if (!item.note_interne_dtdm) return;
    this.dialogService.showInfo(item.note_interne_dtdm, `${this.translate.instant('items.col-tdm-note')} — #${item.item_id}`);
  }

  getFormatSupport(format?: string): string {
    if (!format) return '';
    // Libellé court pour l'imprimé ; les autres valeurs s'affichent telles quelles.
    return format === FORMATS.imprime ? 'Imprimé' : format;
  }

  /** Ligne discrète sous le titre : Type de document · Type de monographie · Format
   *  (ex. « Monographie · Livre · Imprimé ») — valeurs absentes ou « Ne s'applique pas » omises. */
  getInfoDocument(item: Item): string {
    const typeMono = item.type_monographie === 'Ne s\'applique pas' ? '' : item.type_monographie;
    return [item.categorie_document, typeMono, this.getFormatSupport(item.format_support)]
      .filter(v => !!v)
      .join(' · ');
  }

  getPrioriteBadgeClass(priorite: string | undefined | null): string {
    const p = (priorite ?? '').toLowerCase();
    if (p === 'urgent')      return 'badge-priorite--urgent';
    if (p === 'prioritaire') return 'badge-priorite--prioritaire';
    if (p === 'régulier' || p === 'regulier') return 'badge-priorite--regulier';
    return 'badge-priorite--autre';
  }

  getTypeBadgeClass(type: string | undefined): string {
    const t = (type ?? '').toLowerCase();
    if (t.includes('suggestion'))  return 'badge-type--suggest';
    if (t.includes('ccol'))        return 'badge-type--ccol';
    if (t.includes('abonnement'))  return 'badge-type--abo';
    if (t.includes('springer'))    return 'badge-type--springer';
    if (t.includes('peb'))         return 'badge-type--peb';
    if (t.includes('acq'))         return 'badge-type--acq';
    if (t.includes('achat'))       return 'badge-type--achat';
    return 'badge-type--autre';
  }
}
