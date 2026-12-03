import { HttpClient, HttpHeaders, HttpParams } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable, throwError } from "rxjs";
import { catchError, map } from "rxjs/operators";
import { environment } from 'src/environments/environment';

import { ErrorHandlerService } from "./error-handler.service";

export interface Item {
  item_id?: number;
  formulaire_type?: string;
  date_creation?: string;
  priorite_demande?: string;
  titre_document: string;
  sous_titre?: string;
  contenu_autochtone?: boolean;
  isbn_issn?: string;
  editeur?: string;
  date_publication?: string;
  creation_notice_dtdm?: boolean;
  note_dtdm?: string;
  categorie_document?: string;
  format_support?: string;
  fonds_budgetaire?: string;
  fonds_sn_projet?: string;
  bibliotheque?: string;
  localisation_emplacement?: string;
  demandeur: string;
  personne_a_aviser_nom?: string;
  personne_a_aviser_courriel?: string;
  personne_aviser_disponible?: string;
  projet_special?: string;
  statut_bibliotheque?: string;
  statut_acq?: string;
  suivi_acq?: string;
  note_acq?: string;
  bibliotheque_note_interne?: string;
  source_information?: string;
  note_commentaire?: string;
  id_ressource?: string;
  catalogue?: string;
  /** Note interne TDM — distincte de note_dtdm (OCN), voir ChoixNotice_2026-09-22.pdf. */
  note_interne_dtdm?: string;
  date_modification?: string;
  utilisateur_modification?: string;

  /** Tri par l'équipe TechDoc (suggestion publique uniquement) — joints depuis
   *  tbl_reponses.tri_* par item_id_cree, voir controllers/items.js consulterItems. Présents
   *  seulement si l'item provient du formulaire public /suggestion-public (voir
   *  ReponsesModel.createSuggestionPublique) ; absents pour une Suggestion d'achat saisie
   *  directement en interne. */
  tri_statut?:      'accepte' | 'refuse' | null;
  tri_commentaire?: string | null;
  tri_raison_refus?: string | null;
  tri_par?:         string | null;
  tri_par_nom?:     string | null;
  tri_date?:        string | null;
  /** Personne qui a saisi la demande (session au moment de l'envoi du formulaire, tbl_reponses) :
   *  destinataire du courriel de fin de traitement. Absents pour un item sans réponse d'origine
   *  (ex. import en lot). */
  reponse_id?:          number | null;
  saisie_par_nom?:      string | null;
  /** Dernière modification de la demande avant sa soumission (repli de utilisateur_modification). */
  reponse_modifie_par_nom?: string | null;
  saisie_par_courriel?: string | null;

  // Champs tbl_items — ressource électronique
  prix_cad?: number;
  // FIX: devise_originale est VARCHAR(10) en DB → stocker le code court (CAD, USD, EUR, GBP)
  devise_originale?: string;
  prix_devise_originale?: number;
  /** Fonds partagés (Nouvel achat unique / Nouvel abonnement / Modification et CCOL
   *  uniquement) — présent seulement s'il y a un vrai partage (≥ 2 lignes), voir
   *  tbl_items_fonds / models/items-fonds.js. */
  fonds_repartition?: {
    devise_originale: string; prix_devise_originale: number; prix_cad: number;
    fonds_budgetaire: string; pourcentage: number;
  }[];
  periode_couverte?: string;
  nombre_titres_inclus?: number;
  nombre_utilisateurs?: string;
  lien_plateforme?: string;
  acq_responsable_nom?: string;
  description_plateforme?: string;
  format_pret_numerique?: string;

  // tbl_modification_ccol
  precision_demande?: string;
  numero_oclc?: string;
  
  // tbl_nouvel_abonnement
  date_debut_abonnement?: string;
  type_monographie?: string;
  
  // tbl_nouvel_achat_unique
  projets_speciaux?: string;
  format_electronique?: string;
  reserve_cours?: boolean;
  reserve_cours_sigle?: string;
  reserve_cours_session?: string;
  reserve_cours_enseignant?: string;
  bordereau_imprime?: string;
  
  // tbl_peb_tipasa_numerique
  reference_tipasa?: string;
  gobi_vu_format_numerique?: string;
  gobi_version_moins_365_usd?: string;
  libraires_version_moins_500_cad?: string;
  acq_responsable_courriel?: string;
  
  // tbl_requete_acq (Requête Accessibilité)
  reference_usager?: string;
  besoin_specifique_format?: string;
  permalien_sofia?: string;
  fournisseur_contacte_sans_succes?: string;
  exemplaire_detenu?: string;
  exemplaire_electronique_detenu?: string;
  verification_caeb?: string;
  verification_sqla?: string;
  verification_emma?: string;
  acq_numerisation_recommandee?: string;
  acq_date_demande_editeur?: string;
  acq_date_livraison_estimee?: string;

  // tbl_nouvel_achat_unique
  quantite?: number;
  prix_unitaire_devise?: number | null;

  // tbl_suggestion_achat
  auteur?: string;
  usager_statut?: string;
  usager_faculte?: string;
  usager_courriel?: string;
  bibliothecaire_disciplinaire?: string;
  /** Courriel @umontreal.ca de la personne pour qui la suggestion est soumise (ex. TCTB pour un professeur). */
  courriel_tierce_personne?: string | null;
  /** Suggestion d'achat : type de document et édition saisis par l'usager. */
  type_document?: string | null;
  edition?: string | null;
  aviser_reservation?: boolean;
  aviser_reception?: boolean;
  date_requise_cours?: string;
  usager_nom?: string;
  note_usager?: string;
  techdoc_suggestion_transmise?: boolean;
  /** Notes libres de l'équipe TechDoc — onglet « TechDoc Tri » (distinct de tri_commentaire,
   *  le commentaire envoyé au demandeur lors de la décision de tri). */
  techdoc_tri_notes?: string | null;
  acq_raison_annulation?: string;
  acq_isbn?: string;

  // Champs usager à aviser (Nouvel achat unique, Nouvel abonnement)
  usager_aviser_reservation?: string;
  usager_aviser_activation?: string;

}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  count?: number;
  total?: number;
  pagination?: {
    page: number;
    limit: number;
    offset: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
    next: number | null;
    previous: number | null;
  };
}

@Injectable({
  providedIn: "root",
})
export class ItemFormulaireService {
  private url = `${environment.apiUrl}/items`;

  httpOptions: { headers: HttpHeaders } = {
    headers: new HttpHeaders({ 
      "Content-Type": "application/json",
    }),
  };

  constructor(
    private errorHandlerService: ErrorHandlerService,
    private http: HttpClient
  ) {}

  // ==================== CRUD OPERATIONS ====================

  create(item: any): Observable<ApiResponse<Item>> {
    // FIX: formatForApi() appliqué avant l'envoi pour garantir les types DB
    const formattedItem = this.formatForApi(item);
    return this.http
      .post<ApiResponse<Item>>(`${this.url}/add`, formattedItem, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item>>("create")));
  }

  post(item: any): Observable<ApiResponse<Item>> {
    console.log('Données envoyées à l\'API:', item);
    return this.create(item);
  }

  getAll(opts: {
    limit?: number;
    offset?: number;
    search?: string;
    // Filtres à une ou plusieurs valeurs (liste = paramètre répété, voir controllers/items.js).
    bibliotheque?: string | string[];
    /** Statut ACQ (controllers/items.js : statut_acq, ou ancien statut_bibliotheque de même valeur). */
    statut?: string | string[];
    statut_bibliotheque?: string;
    suivi_acq?: string | string[];
    formulaire_type?: string | string[];
    /** Un ou plusieurs fonds, séparés par des virgules. */
    fonds_budgetaire?: string;
    priorite_demande?: string | string[];
    /** Précision de la demande (Modification et CCOL). */
    precision_demande?: string | string[];
    /** Type de document (tbl_items.categorie_document). */
    categorie_document?: string | string[];
    /** Type de monographie (Nouvel abonnement, Nouvel achat unique, Requête ACQ). */
    type_monographie?: string | string[];
    /** Profil TDM : ne renvoyer que les items routés vers le TDM (Création de notice = Oui). */
    creation_notice_dtdm?: boolean;
    /** Année de date_creation (ex. "2026") — voir tableau de bord admin. */
    annee?: string;
    /** Ne renvoyer que les items créés par CET import en lot (tbl_items.import_log_id) —
     *  voir import.component.ts, bouton "Voir les items importés". */
    import_log_id?: string;
    /** Demandeur exact. */
    demandeur?: string;
    /** Champs TDM : 'vide' ou 'rempli'. */
    note_dtdm?: 'vide' | 'rempli';
    note_interne_dtdm?: 'vide' | 'rempli';
    catalogue?: 'vide' | 'rempli';
    sort?: string;
    order?: 'asc' | 'desc';
    /** Export Excel de Rechercher : limite relevée (5000) côté serveur. */
    export?: boolean;
  } = {}): Observable<ApiResponse<Item[]>> {
    let p = new HttpParams()
      .set('limit',  String(opts.limit  ?? 50))
      .set('offset', String(opts.offset ?? 0));

    if (opts.search)               p = p.set('search',               opts.search);
    // Une valeur ou une liste (paramètre répété) ; liste vide = pas de filtre.
    const liste = (cle: string, v?: string | string[]) => {
      for (const x of (Array.isArray(v) ? v : [v])) if (x) p = p.append(cle, x);
    };
    liste('bibliotheque',       opts.bibliotheque);
    liste('statut',             opts.statut);
    if (opts.statut_bibliotheque)  p = p.set('statut_bibliotheque',  opts.statut_bibliotheque);
    liste('suivi_acq',          opts.suivi_acq);
    liste('formulaire_type',    opts.formulaire_type);
    if (opts.fonds_budgetaire)     p = p.set('fonds_budgetaire',     opts.fonds_budgetaire);
    liste('priorite_demande',   opts.priorite_demande);
    liste('precision_demande',  opts.precision_demande);
    liste('categorie_document', opts.categorie_document);
    liste('type_monographie',   opts.type_monographie);
    if (opts.creation_notice_dtdm != null) p = p.set('creation_notice_dtdm', String(opts.creation_notice_dtdm));
    if (opts.annee)                p = p.set('annee',                opts.annee);
    if (opts.import_log_id)        p = p.set('import_log_id',        opts.import_log_id);
    if (opts.demandeur)            p = p.set('demandeur',            opts.demandeur);
    if (opts.note_dtdm)            p = p.set('note_dtdm',            opts.note_dtdm);
    if (opts.note_interne_dtdm)    p = p.set('note_interne_dtdm',    opts.note_interne_dtdm);
    if (opts.catalogue)            p = p.set('catalogue',            opts.catalogue);
    if (opts.sort)                p = p.set('sort',                 opts.sort);
    if (opts.order)                p = p.set('order',                opts.order);
    if (opts.export)               p = p.set('export',               '1');

    return this.http
      .get<ApiResponse<Item[]>>(`${this.url}/all`, { headers: this.httpOptions.headers, params: p })
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item[]>>("getAll")));
  }

  getById(id: number): Observable<ApiResponse<Item>> {
    return this.http
      .get<ApiResponse<Item>>(`${this.url}/fiche/${id}`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item>>("getById")));
  }

  consulter(id: number): Observable<ApiResponse<Item>> {
    return this.getById(id);
  }

  /** « Suggestion d'achat transmise en bibliothèque » (page de décision, équipe de tri / Admin). */
  majTechdocTransmise(id: number, transmise: boolean): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(`${this.url}/${id}/techdoc-transmise`,
      { techdoc_suggestion_transmise: transmise }, this.httpOptions);
  }

  update(item: any): Observable<ApiResponse<Item>> {
    if (!item.item_id) {
      return throwError(() => new Error("ID de l'item manquant pour la mise à jour"));
    }

    const formattedItem = this.formatForApi(item);
    console.log('Données de mise à jour envoyées:', formattedItem);
    
    return this.http
      .put<ApiResponse<Item>>(`${this.url}/save/${item.item_id}`, formattedItem, this.httpOptions)
      .pipe(
        map(response => {
          console.log('Réponse de mise à jour:', response);
          return response;
        }),
        catchError(this.errorHandlerService.handleError<ApiResponse<Item>>("update"))
      );
  }

  delete(id: number): Observable<ApiResponse<Item>> {
    return this.http
      .delete<ApiResponse<Item>>(`${this.url}/delete/${id}`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item>>("delete")));
  }

  // ==================== FILTERING & SEARCH ====================

  search(term: string): Observable<ApiResponse<Item[]>> {
    return this.http
      .get<ApiResponse<Item[]>>(`${this.url}/search?q=${encodeURIComponent(term)}`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item[]>>("search")));
  }

  getByType(type: string): Observable<ApiResponse<Item[]>> {
    return this.http
      .get<ApiResponse<Item[]>>(`${this.url}/type/${encodeURIComponent(type)}`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item[]>>("getByType")));
  }

  getByStatus(status: string): Observable<ApiResponse<Item[]>> {
    return this.http
      .get<ApiResponse<Item[]>>(`${this.url}/status/${encodeURIComponent(status)}`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item[]>>("getByStatus")));
  }

  // ==================== STATISTICS ====================

  getStatistics(): Observable<ApiResponse<any>> {
    return this.http
      .get<ApiResponse<any>>(`${this.url}/statistics`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<any>>("getStatistics")));
  }

  // ==================== BATCH OPERATIONS ====================

  createBatch(items: any[]): Observable<ApiResponse<Item[]>> {
    return this.http
      .post<ApiResponse<Item[]>>(`${this.url}/batch`, items, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<ApiResponse<Item[]>>("createBatch")));
  }

  // ==================== TEST ROUTE ====================

  testConnection(): Observable<any> {
    return this.http
      .get<any>(`${this.url}/test`, this.httpOptions)
      .pipe(catchError(this.errorHandlerService.handleError<any>("testConnection")));
  }

  // ==================== UTILITY METHODS ====================

  validateItem(item: Item): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!item.titre_document || item.titre_document.trim() === '') {
      errors.push('Le titre du document est obligatoire');
    }
    if (!item.demandeur || item.demandeur.trim() === '') {
      errors.push('Le demandeur est obligatoire');
    }
    if (!item.fonds_budgetaire || item.fonds_budgetaire.trim() === '') {
      errors.push('Le fonds budgétaire est obligatoire');
    }
    if (item.titre_document && item.titre_document.length > 500) {
      errors.push('Le titre du document ne peut pas dépasser 500 caractères');
    }
    if (item.sous_titre && item.sous_titre.length > 500) {
      errors.push('Le sous-titre ne peut pas dépasser 500 caractères');
    }
    if (item.isbn_issn && item.isbn_issn.length > 50) {
      errors.push('L\'ISBN/ISSN ne peut pas dépasser 50 caractères');
    }
    if (item.editeur && item.editeur.length > 300) {
      errors.push('L\'éditeur ne peut pas dépasser 300 caractères');
    }
    if (item.demandeur && item.demandeur.length > 200) {
      errors.push('Le demandeur ne peut pas dépasser 200 caractères');
    }
    if (item.fonds_budgetaire && item.fonds_budgetaire.length > 200) {
      errors.push('Le fonds budgétaire ne peut pas dépasser 200 caractères');
    }
    // FIX: validation de la longueur de devise_originale (VARCHAR(10) en DB)
    if (item.devise_originale && item.devise_originale.length > 10) {
      errors.push('Le code de devise ne peut pas dépasser 10 caractères (ex: CAD, USD, EUR, GBP)');
    }

    return { valid: errors.length === 0, errors };
  }

  formatForApi(item: any): any {
    const formattedItem = { ...item };
    
    // FIX: tous les booléens explicitement castés
    // creation_notice_dtdm est tri-état (Oui / Non / vide) — `null` signifie "pas encore
    // décidé" et doit rester tel quel, pas être casté à `false` (Non).
    if (formattedItem.creation_notice_dtdm != null) {
      formattedItem.creation_notice_dtdm = Boolean(formattedItem.creation_notice_dtdm);
    }
    if (formattedItem.aviser_reception !== undefined) {
      formattedItem.aviser_reception = Boolean(formattedItem.aviser_reception);
    }
    // FIX: reserve_cours doit être un booléen pour tbl_nouvel_achat_unique (boolean en DB)
    if (formattedItem.reserve_cours !== undefined) {
      formattedItem.reserve_cours = Boolean(formattedItem.reserve_cours);
    }
    if (formattedItem.techdoc_suggestion_transmise !== undefined) {
      formattedItem.techdoc_suggestion_transmise = Boolean(formattedItem.techdoc_suggestion_transmise);
    }
// Vider les chaînes vides → null
    Object.keys(formattedItem).forEach(key => {
      if (formattedItem[key] === '') {
        formattedItem[key] = null;
      }
    });
    
    // Trim des champs texte critiques
    formattedItem.titre_document    = formattedItem.titre_document?.trim()    || null;
    formattedItem.demandeur         = formattedItem.demandeur?.trim()         || null;
    formattedItem.fonds_budgetaire  = formattedItem.fonds_budgetaire?.trim()  || null;

    // FIX: si devise_originale est un libellé long (ancienne valeur), extraire le code
    // Permet la rétrocompatibilité si des données anciennes sont rechargées
    if (formattedItem.devise_originale && formattedItem.devise_originale.length > 10) {
      const deviseCodes: { [key: string]: string } = {
        'CAD - Dollar Canadien': 'CAD',
        'USD - Dollar US':       'USD',
        'EUR - Euro':            'EUR',
        'GBP - Livre Sterling':  'GBP',
      };
      formattedItem.devise_originale = deviseCodes[formattedItem.devise_originale] 
        || formattedItem.devise_originale.substring(0, 3);
    }
    
    return formattedItem;
  }

  checkExisting(id: number): Observable<boolean> {
    return this.getById(id).pipe(
      map(response => response.success && !!response.data),
      catchError(() => [false])
    );
  }
}