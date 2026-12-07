import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, Subject, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface SuggestionPayload {
  type_formulaire: "Suggestion d'achat - Usager";
  usager_nom:      string;
  usager_courriel: string;
  usager_statut:   string;
  reponses:        Record<string, any>;
}

export interface NouvelAchatPayload {
  type_formulaire: 'Nouvel achat unique';
  usager_nom:      string;
  usager_courriel: string;
  usager_statut:   string;
  reponses: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  };
}

export interface Reponse {
  id: number;
  type_formulaire: string;
  usager_nom: string;
  usager_courriel: string;
  /** Dernière modification (auteur ou collègue). */
  modifie_par_nom?: string | null;
  modifie_par_courriel?: string | null;
  date_modification?: string | null;
  usager_statut: string;
  reponses: any;
  dateA: string;
  item_id_cree?: number | null;
  statut_approbation?: string | null;
  statut_acq?: string | null;
  suivi_acq?: string | null;
  statut_bibliotheque?: string | null;
  /** Existence réelle de l'item lié (item_id_cree) dans tbl_items — peut être false si
   *  l'item a été supprimé alors que la réponse existe toujours. Voir
   *  ReponsesModel.findAll/findById (backend) et canSupprimer (reponses-list.component.ts). */
  item_existe?: boolean;
  item_statut_bibliotheque?: string | null;
  /** Statut de tri d'une suggestion publique (TechDoc) — voir getTri/deciderTri. 'a_trier' :
   *  pas encore triée. Un refus n'arrête pas le circuit : la décision finale revient aux ACQ,
   *  qui voient l'avis et son commentaire. Null pour les autres formulaires. */
  tri_statut?: 'a_trier' | 'accepte' | 'refuse' | null;
  tri_commentaire?: string | null;
  tri_raison_refus?: string | null;
  tri_par_nom?: string | null;
  tri_date?: string | null;
}

export interface DemandeUsager {
  id: number;
  type_formulaire: string;
  /** Dernière modification, ex. par un collègue qui a complété la demande. */
  modifie_par_nom?: string | null;
  modifie_par_courriel?: string | null;
  date_modification?: string | null;
  titre_document: string | null;
  dateA: string;
  statut_approbation: string | null;
  commentaire_admin: string | null;
  date_traitement: string | null;
  usager_statut: string | null;
  isbn_issn: string | null;
  editeur: string | null;
  bibliotheque: string | null;
  prix_cad: string | null;
  devise_originale: string | null;
  statut_bibliotheque: string | null;
  statut_acq: string | null;
  suivi_acq: string | null;
  note_acq: string | null;
  note_commentaire: string | null;
  /** Numéro de l'item (demande transmise) — null tant que la demande n'est pas soumise. */
  item_id: number | null;
  /** Précision de la demande (Modification et CCOL). */
  precision_demande: string | null;
}

/** Demande affichée dans la liste « Toutes les demandes » (profil Usager, lecture seule,
 *  transparence système) — volontairement plus restreinte que DemandeUsager : aucune
 *  information personnelle, financière ou note interne, voir ReponsesModel.findAllPublic. */
export interface DemandePublique {
  id: number;
  type_formulaire: string;
  dateA: string;
  titre_document: string | null;
  bibliotheque: string | null;
  statut_bibliotheque: string | null;
  statut_acq: string | null;
  suivi_acq: string | null;
  item_id: number | null;
  precision_demande: string | null;
  /** Auteur et décision : une demande non soumise d'un collègue peut être complétée. */
  usager_nom?: string | null;
  statut_approbation?: string | null;
  tri_statut?: string | null;
  modifie_par_nom?: string | null;
  date_modification?: string | null;
}

/** Décision de l'équipe TechDoc sur une suggestion publique. */
export type TriDecision = 'accepte' | 'refuse';

/** Suggestion publique (communauté UdeM) dans la file de tri ou son historique. */
export interface SuggestionTri {
  id:                  number;
  dateA:               string;
  usager_nom:          string;
  usager_courriel:     string;
  usager_statut:       string | null;
  reponses:            Record<string, any>;
  tri_statut:          'a_trier' | TriDecision;
  tri_commentaire:     string | null;
  tri_raison_refus?:   string | null;
  tri_par:             string | null;
  tri_par_nom:         string | null;
  tri_date:            string | null;
  item_id_cree:        number | null;
  statut_bibliotheque: string | null;
  suivi_acq:           string | null;
  note_acq:            string | null;
  statut_acq:          string | null;
}

export interface PaginatedResponse {
  data: Reponse[];
  total: number;
  page: number;
  limit: number;
}

@Injectable({ providedIn: 'root' })
export class ReponsesService {

  private readonly baseUrl = `${environment.apiUrl}/reponses`;

  readonly pendingRefresh$ = new Subject<void>();

  triggerPendingRefresh(): void {
    this.pendingRefresh$.next();
  }

  private httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(private http: HttpClient) {}

  // ──────────────────────────────────────────────────────────
  // SUGGESTION D'ACHAT
  // Composant : suggestion-public.component.ts
  // Route     : POST /reponses/suggestion
  // ──────────────────────────────────────────────────────────
  envoyerSuggestion(reponses: Record<string, any>): Observable<any> {
    const body: SuggestionPayload = {
      type_formulaire: "Suggestion d'achat - Usager",
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses
    };
    return this.http
      .post(`${this.baseUrl}/suggestion`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerSuggestion')));
  }

  // ──────────────────────────────────────────────────────────
  // SUGGESTION D'ACHAT — formulaire public embarqué (iframe, communauté UdeM connectée)
  // Composant : public/suggestion-embed/suggestion-embed.component.ts
  // Route     : POST /reponses/suggestion-publique
  // Le nom et le courriel du demandeur sont pris côté backend dans le JWT, pas ici. La
  // demande entre dans la file de tri de l'équipe TechDoc (voir getTri / deciderTri).
  // ──────────────────────────────────────────────────────────
  envoyerSuggestionPublique(usager_statut: string, reponses: Record<string, any>): Observable<any> {
    return this.http
      .post(`${this.baseUrl}/suggestion-publique`, { usager_statut, reponses }, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerSuggestionPublique')));
  }

  // ──────────────────────────────────────────────────────────
  // TRI DES SUGGESTIONS PUBLIQUES (équipe TechDoc)
  // Composant : usager/pages/tri-suggestions/tri-suggestions.component.ts
  // Routes    : GET /reponses/tri, PUT /reponses/:id/tri
  // ──────────────────────────────────────────────────────────
  getTri(opts: {
    statut?: 'a_trier' | 'a_completer' | 'soumise' | 'refuse' | 'refus_envoye';
    search?: string;
    /** Tri sur la date affichée ; absent = ordre par priorité (à trier d'abord). */
    ordre?: 'date_desc' | 'date_asc';
    limit?: number; offset?: number;
  } = {}): Observable<{ data: SuggestionTri[]; total: number; a_trier: number }> {
    const params: Record<string, string> = {
      limit:  String(opts.limit  ?? 20),
      offset: String(opts.offset ?? 0),
    };
    if (opts.statut) params['statut'] = opts.statut;
    if (opts.search) params['search'] = opts.search;
    if (opts.ordre)  params['ordre']  = opts.ordre;

    return this.http
      .get<{ data: SuggestionTri[]; total: number; a_trier: number }>(`${this.baseUrl}/tri`, { params })
      .pipe(
        map(res => ({
          ...res,
          data: res.data.map(r => ({
            ...r,
            reponses: typeof r.reponses === 'string' ? JSON.parse(r.reponses) : (r.reponses ?? {}),
          })),
        })),
        catchError(this.handleError('getTri'))
      );
  }

  /** Nombre de suggestions en attente de tri (pastille du menu). */
  compterATrier(): Observable<number> {
    return this.getTri({ statut: 'a_trier', limit: 1 }).pipe(map(res => res.a_trier));
  }

  /** 409 si un autre membre de l'équipe a déjà traité la suggestion, ou si l'avis ne peut plus
   *  être modifié (soumise aux ACQ) — message dans error.error.
   *  techdocTriNotes : notes internes de l'équipe TechDoc, saisies en même temps que la
   *  décision — reportées dans tbl_reponses.reponses (voir decisionTri côté backend), reprises
   *  si la suggestion est ensuite matérialisée en item. « Transmise en bibliothèque » est
   *  cochée automatiquement par le backend à la décision. */
  deciderTri(
    id: number, decision: TriDecision, raison: string | null, commentaire: string | null,
    techdocTriNotes: string | null = null, modifier = false,
  ): Observable<{ success: boolean }> {
    return this.http
      .put<{ success: boolean }>(`${this.baseUrl}/${id}/tri`, {
        decision, raison, commentaire,
        techdoc_tri_notes: techdocTriNotes,
        // Modification d'un avis déjà rendu (tant que la suggestion n'est pas soumise aux ACQ).
        modifier,
      }, this.httpOptions)
      .pipe(catchError(this.handleError('deciderTri')));
  }

  /** « Suggestion d'achat transmise en bibliothèque » (équipe de tri / Admin) pour une suggestion
   *  pas encore matérialisée en item — sinon ItemFormulaireService.majTechdocTransmise. */
  majTechdocTransmise(id: number, transmise: boolean): Observable<{ success: boolean }> {
    return this.http
      .put<{ success: boolean }>(`${this.baseUrl}/${id}/techdoc-transmise`,
        { techdoc_suggestion_transmise: transmise }, this.httpOptions)
      .pipe(catchError(this.handleError('majTechdocTransmise')));
  }

  // ──────────────────────────────────────────────────────────
  // NOUVEL ACHAT UNIQUE
  // Composant : nouvel-achat.component.ts
  // Route     : POST /reponses/nouvel-achat
  // ──────────────────────────────────────────────────────────
  envoyerNouvelAchat(payload: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  }): Observable<any> {
    const body: NouvelAchatPayload = {
      type_formulaire: 'Nouvel achat unique',
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses: {
        baseData:     payload.baseData,
        specificData: payload.specificData
      }
    };
    return this.http
      .post(`${this.baseUrl}/nouvel-achat`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerNouvelAchat')));
  }

  // ──────────────────────────────────────────────────────────
  // NOUVEL ABONNEMENT
  // Composant : nouvel-abonnement.component.ts
  // Route     : POST /reponses/nouvel-abonnement
  // ──────────────────────────────────────────────────────────
  envoyerNouvelAbonnement(payload: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  }): Observable<any> {
    const body = {
      type_formulaire: 'Nouvel abonnement',
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses: {
        baseData:     payload.baseData,
        specificData: payload.specificData
      }
    };
    return this.http
      .post(`${this.baseUrl}/nouvel-abonnement`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerNouvelAbonnement')));
  }

  // ──────────────────────────────────────────────────────────
  // REQUÊTE ACCESSIBILITÉ
  // Composant : requete-accessibilite.component.ts
  // Route     : POST /reponses/requete-accessibilite
  // ──────────────────────────────────────────────────────────
  envoyerRequeteAccessibilite(payload: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  }): Observable<any> {
    const body = {
      type_formulaire: 'Requête ACQ Accessibilité',
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses: {
        baseData:     payload.baseData,
        specificData: payload.specificData
      }
    };
    return this.http
      .post(`${this.baseUrl}/requete-accessibilite`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerRequeteAccessibilite')));
  }

  // ──────────────────────────────────────────────────────────
  // MODIFICATION ET CCOL
  // Composant : modification-ccol.component.ts
  // Route     : POST /reponses/modification-ccol
  // ──────────────────────────────────────────────────────────
  envoyerModificationCcol(payload: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  }): Observable<any> {
    const body = {
      type_formulaire: 'Modification et CCOL',
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses: {
        baseData:     payload.baseData,
        specificData: payload.specificData
      }
    };
    return this.http
      .post(`${this.baseUrl}/modification-ccol`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerModificationCcol')));
  }

  // ──────────────────────────────────────────────────────────
  // PEB TIPASA NUMÉRIQUE
  // Composant : peb-tipasa-numerique.component.ts
  // Route     : POST /reponses/peb-tipasa
  // ──────────────────────────────────────────────────────────
  envoyerPebTipasa(payload: {
    baseData:     Record<string, any>;
    specificData: Record<string, any>;
  }): Observable<any> {
    const body = {
      type_formulaire: 'PEB Tipasa numérique',
      usager_nom:      this.getNomSession(),
      usager_courriel: sessionStorage.getItem('courrielAdmin') ?? '',
      usager_statut:   sessionStorage.getItem('groupeAdmin')   ?? '',
      reponses: {
        baseData:     payload.baseData,
        specificData: payload.specificData
      }
    };
    return this.http
      .post(`${this.baseUrl}/peb-tipasa`, body, this.httpOptions)
      .pipe(catchError(this.handleError('envoyerPebTipasa')));
  }

  // ──────────────────────────────────────────────────────────
  // PIÈCES JOINTES (section Bibliothèque des formulaires)
  // Fichiers acceptés : PDF, Excel (.xlsx/.xls), courriel (.msg/.eml) — 3 max, 10 Mo chacun.
  // Route : POST /reponses/:id/pieces-jointes (multipart/form-data, champ "fichiers")
  // ──────────────────────────────────────────────────────────
  uploaderPiecesJointes(reponseId: number, fichiers: File[]): Observable<any> {
    const fd = new FormData();
    fichiers.forEach(f => fd.append('fichiers', f));
    // Ne pas passer httpOptions : HttpClient fixe automatiquement le
    // Content-Type multipart/form-data (avec boundary) pour un FormData.
    return this.http
      .post(`${this.baseUrl}/${reponseId}/pieces-jointes`, fd)
      .pipe(catchError(this.handleError('uploaderPiecesJointes')));
  }

  getPiecesJointes(reponseId: number): Observable<{ data: any[] }> {
    return this.http
      .get<{ data: any[] }>(`${this.baseUrl}/${reponseId}/pieces-jointes`)
      .pipe(catchError(this.handleError('getPiecesJointes')));
  }

  // ── Côté admin : pièces jointes rattachées directement à un item ──────────
  // (celles de la réponse d'origine une fois liées, + celles ajoutées par un admin)
  // Route : POST/GET /items/:id/pieces-jointes
  uploaderPiecesJointesItem(itemId: number, fichiers: File[]): Observable<any> {
    const fd = new FormData();
    fichiers.forEach(f => fd.append('fichiers', f));
    return this.http
      .post(`${environment.apiUrl}/items/${itemId}/pieces-jointes`, fd)
      .pipe(catchError(this.handleError('uploaderPiecesJointesItem')));
  }

  getPiecesJointesParItem(itemId: number): Observable<{ data: any[] }> {
    return this.http
      .get<{ data: any[] }>(`${environment.apiUrl}/items/${itemId}/pieces-jointes`)
      .pipe(catchError(this.handleError('getPiecesJointesParItem')));
  }

  supprimerPieceJointe(pieceId: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/pieces-jointes/${pieceId}`)
      .pipe(catchError(this.handleError('supprimerPieceJointe')));
  }

  /** Contenu d'une pièce jointe, via HttpClient : la route exige le jeton de connexion
   *  (ajouté par AuthInterceptor), qu'un simple lien <a href> n'envoie pas. */
  telechargerPieceJointe(pieceId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/pieces-jointes/${pieceId}/telecharger`, { responseType: 'blob' });
  }

  // ──────────────────────────────────────────────────────────
  // LECTURE (commun)
  // ──────────────────────────────────────────────────────────
  lister(type?: string, page = 1, limit = 20): Observable<any> {
    const params: any = { page, limit };
    if (type) params['type'] = type;
    return this.http
      .get(this.baseUrl, { params })
      .pipe(catchError(this.handleError('lister')));
  }

  /**
   * Récupère toutes les réponses avec pagination et filtres
   */
  getAll(
    type?: string,
    statut?: string,
    page: number = 1,
    limit: number = 20,
    suivi_acq?: string,
    statut_bibliotheque?: string
  ): Observable<PaginatedResponse> {
    const params: any = { page, limit };
    if (type)               params['type']               = type;
    if (statut)             params['statut']             = statut;
    if (suivi_acq)          params['suivi_acq']          = suivi_acq;
    if (statut_bibliotheque) params['statut_bibliotheque'] = statut_bibliotheque;
    return this.http
      .get<PaginatedResponse>(this.baseUrl, { params })
      .pipe(catchError(this.handleError('getAll')));
  }

  /** Réponses en attente filtrées par statut_bibliotheque (pour le header et la liste ACQ).
   *  Seules les demandes où statut_acq ET suivi_acq sont vides/null sont incluses. */
  getPendingBib(limit = 5): Observable<{
    count: number;
    reponses: (Pick<Reponse, 'id' | 'type_formulaire' | 'usager_nom' | 'dateA'> & {
      source: 'reponse' | 'import' | 'reponse-created';
      item_id: number | null;
      statut_acq?: string | null;
      suivi_acq?:  string | null;
    })[];
  }> {
    return this.http
      .get<{ count: number; reponses: any[] }>(`${this.baseUrl}/pending`, {
        params: {
          limit,
          statut_field:    'statut_bibliotheque',
          statut_value:    'Soumettre aux ACQ',
          null_statut_acq: 'true',
          null_suivi_acq:  'true',
        }
      })
      .pipe(catchError(this.handleError('getPendingBib')));
  }

  getById(id: number): Observable<Reponse> {
    return this.http
      .get<Reponse>(`${this.baseUrl}/${id}`)
      .pipe(catchError(this.handleError('getById')));
  }

  /** Crée l'item dans tbl_items depuis la réponse (idempotent). */
  creerItem(reponseId: number): Observable<{ success: boolean; item_id: number; reponse_id: number }> {
    return this.http
      .post<{ success: boolean; item_id: number; reponse_id: number }>(
        `${this.baseUrl}/${reponseId}/creer-item`,
        {}
      )
      .pipe(catchError(this.handleError('creerItem')));
  }

  getPending(limit = 5): Observable<{
    count: number;
    reponses: (Pick<Reponse, 'id' | 'type_formulaire' | 'usager_nom' | 'dateA'> & {
      source: 'reponse' | 'import' | 'reponse-created';
      item_id: number | null;
    })[];
  }> {
    return this.http
      .get<{ count: number; reponses: any[] }>(`${this.baseUrl}/pending`, {
        params: { limit }
      })
      .pipe(catchError(this.handleError('getPending')));
  }

  getPendingAcq(limit = 5): Observable<{
    count: number;
    reponses: (Pick<Reponse, 'id' | 'type_formulaire' | 'usager_nom' | 'dateA'> & {
      source: 'reponse' | 'import' | 'reponse-created';
      item_id: number | null;
    })[];
  }> {
    return this.http
      .get<{ count: number; reponses: any[] }>(`${this.baseUrl}/pending`, {
        params: { limit, statut_field: 'suivi_acq', statut_value: 'En attente de traitement' }
      })
      .pipe(catchError(this.handleError('getPendingAcq')));
  }

  getByEmail(email: string): Observable<{ data: DemandeUsager[] }> {
    return this.http
      .get<{ data: DemandeUsager[] }>(`${this.baseUrl}/profil`, { params: { email } })
      .pipe(catchError(this.handleError('getByEmail')));
  }

  getAllPublic(opts: {
    limit?: number; offset?: number; search?: string;
    type_formulaire?: string; bibliotheque?: string;
    dateDebut?: string; dateFin?: string;
    /** Même catégorisation que demandeBadgeStatut() — voir lib/DemandeStatut.ts. */
    statut?: 'attente' | 'soumise' | 'traitee';
    /** Demandes non envoyées de l'équipe : seulement celles qu'un collègue peut compléter. */
    collaboration?: boolean;
  } = {}): Observable<{ data: DemandePublique[]; total: number }> {
    const params: Record<string, string> = {
      limit:  String(opts.limit  ?? 25),
      offset: String(opts.offset ?? 0),
    };
    if (opts.search)          params['search']          = opts.search;
    if (opts.type_formulaire) params['type_formulaire']  = opts.type_formulaire;
    if (opts.bibliotheque)    params['bibliotheque']     = opts.bibliotheque;
    if (opts.dateDebut)       params['dateDebut']        = opts.dateDebut;
    if (opts.dateFin)         params['dateFin']          = opts.dateFin;
    if (opts.statut)          params['statut']           = opts.statut;
    if (opts.collaboration)   params['collaboration']    = '1';

    return this.http
      .get<{ data: DemandePublique[]; total: number }>(`${this.baseUrl}/public`, { params })
      .pipe(catchError(this.handleError('getAllPublic')));
  }

  getReponseById(id: number): Observable<any> {
    return this.http
      .get<any>(`${this.baseUrl}/${id}`)
      .pipe(catchError(this.handleError('getReponseById')));
  }

  /** `version` = date de dernière modification de la demande chargée (null si jamais modifiée) :
   *  le serveur refuse (409) si quelqu'un l'a modifiée entre-temps. Omise : pas de contrôle. */
  updateReponse(id: number, reponses: any, version?: string | null): Observable<{ success: boolean }> {
    const corps = version === undefined ? { reponses } : { reponses, version };
    return this.http
      .patch<{ success: boolean }>(`${this.baseUrl}/${id}`, corps)
      .pipe(catchError(this.handleError('updateReponse')));
  }

  /** Synchronise statut_acq / suivi_acq sur tbl_reponses après une décision ACQ. */
  updateReponseStatut(id: number, fields: { statut_acq?: string | null; suivi_acq?: string | null }): Observable<{ success: boolean }> {
    return this.http
      .patch<{ success: boolean }>(`${this.baseUrl}/${id}`, fields)
      .pipe(catchError(this.handleError('updateReponseStatut')));
  }

  supprimer(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError(this.handleError('supprimer')));
  }

  // ──────────────────────────────────────────────────────────
  // PRIVÉS
  // ──────────────────────────────────────────────────────────
  private getNomSession(): string {
    return `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim();
  }

  private handleError(operation = 'operation') {
    return (error: any): Observable<never> => {
      console.error(`[ReponsesService] ${operation}:`, error);
      return throwError(() => error);
    };
  }
}