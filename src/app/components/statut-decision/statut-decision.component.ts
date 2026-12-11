import { Component, OnInit, OnDestroy } from '@angular/core';
import { Observable, Subscription, from, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { ListeChoixOptions, formulaireTypeLabel, formulaireTypeIcon, creationNoticeParDefaut, suivisAcqPourType, SUIVIS_RESSOURCE_ACTIVEE } from '../../lib/ListeChoixOptions';
import { ouvrirFenetreImpression, ecrireImpressionBordereau } from '../../lib/PrintBordereau';
import { Item, ItemFormulaireService } from '../../services/items-formulaire.service';
import { ReponsesService } from '../../services/reponses.service';
import { AuthService } from '../../services/auth.service';
import { environment } from 'src/environments/environment';
import { courrielsPourEnvoi } from '../../lib/ValidateurCourriels';
import { FIELD_LABELS, CHAMPS_COURRIEL_DEMANDE, LIBELLES_COURRIEL_DEMANDE } from '../../lib/DemandeDetailFields';

/** Expéditeurs du courriel de décision (adresses dans la configuration n8n). */
export const EXPEDITEURS_COURRIEL = [
  { valeur: 'acqmono', libelle: 'acqmono@bib.umontreal.ca' },
  { valeur: 'acqperi', libelle: 'acqperi@bib.umontreal.ca' },
] as const;
type Expediteur = typeof EXPEDITEURS_COURRIEL[number]['valeur'];

/** Pièce jointe du courriel : même limite que le backend (POST /courriels/decision). */
const PJ_TAILLE_MAX = 3 * 1024 * 1024;
const URL_RE = /^https?:\/\/\S+$/i;

/** Contenu base64 d'un fichier (sans le préfixe data:). */
function lireBase64(fichier: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload  = () => resolve(String(lecteur.result).split(',')[1] || '');
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.readAsDataURL(fichier);
  });
}

@Component({
  selector: 'app-statut-decision',
  templateUrl: './statut-decision.component.html',
  styleUrls: ['./statut-decision.component.css']
})
export class StatutDecisionComponent implements OnInit, OnDestroy {
  private routeSub?: Subscription;
  form: FormGroup;
  reponseId: number | null = null;
  itemId: number | null = null;
  item: Item | null = null;
  loadingItem = false;
  submitting = false;
  successMessage: string | null = null;
  errorMessage: string | null = null;
  emailSent = false;
  /** Envoi des courriels en cours (après l'enregistrement). */
  envoiEnCours = false;
  /** Adresses pour lesquelles l'envoi a échoué. */
  echecsEnvoi: string[] = [];
  options = new ListeChoixOptions();
  /** Onglet demandé — « tri » (TechDoc Tri), « acq » (Décision ACQ) ou « tdm » (TDM – Choix de
   *  notice), piloté par ?tab= (voir item-detail.component.html, boutons de la barre
   *  d'actions). L'onglet réellement affiché est ongletActif (règles d'accès ci-dessous). */
  activeTab: 'tri' | 'acq' | 'tdm' = 'acq';
  setActiveTab(tab: 'tri' | 'acq' | 'tdm'): void { this.activeTab = tab; }

  /** Onglet « TechDoc Tri » (étape du tri d'une suggestion d'achat, en lecture seule) :
   *  Admin, TDM et TechDoc, pour une suggestion d'achat seulement. */
  get voirOngletTri(): boolean {
    return (this.authService.isAdmin || this.authService.isTdm || this.authService.isTechDoc)
        && this.isSuggestion;
  }
  /** TechDoc : accès à l'onglet de tri uniquement (ni décision ACQ, ni TDM, ni enregistrement). */
  get techDocSeul(): boolean { return this.authService.isTechDoc; }

  get ongletActif(): 'tri' | 'acq' | 'tdm' {
    if (this.techDocSeul) return 'tri';
    if (this.activeTab === 'tri' && !this.voirOngletTri) return 'acq';
    return this.activeTab;
  }

  /** « Suggestion d'achat transmise en bibliothèque » : cochée automatiquement à la décision de
   *  tri, modifiable ensuite par l'équipe de tri et les Admin (isAdmin inclut SuperAdmin). */
  get peutModifierTransmise(): boolean { return this.authService.isAdmin || this.authService.isTechDoc; }

  enregistrementTransmise = false;
  erreurTransmise: string | null = null;

  basculerTransmise(event: Event): void {
    const input     = event.target as HTMLInputElement;
    const transmise = input.checked;
    const precedent = !!this.item?.techdoc_suggestion_transmise;
    if (!this.item || this.enregistrementTransmise) { input.checked = precedent; return; }

    // Item matérialisé → tbl_suggestion_achat ; sinon la réponse d'origine (tbl_reponses.reponses).
    const appel$ = this.itemId
      ? this.itemService.majTechdocTransmise(this.itemId, transmise)
      : this.reponseId
        ? this.reponsesService.majTechdocTransmise(this.reponseId, transmise)
        : null;
    if (!appel$) { input.checked = precedent; return; }

    this.enregistrementTransmise = true;
    this.erreurTransmise = null;
    this.item.techdoc_suggestion_transmise = transmise;
    appel$.subscribe({
      next: (res: any) => {
        this.enregistrementTransmise = false;
        if (!res?.success) this.annulerTransmise(input, precedent);
      },
      error: () => {
        this.enregistrementTransmise = false;
        this.annulerTransmise(input, precedent);
      }
    });
  }

  private annulerTransmise(input: HTMLInputElement, precedent: boolean): void {
    if (this.item) this.item.techdoc_suggestion_transmise = precedent;
    input.checked = precedent;
    this.erreurTransmise = "La modification n'a pas pu être enregistrée. Réessayez.";
  }

  /** Libellé court d'affichage pour un type de formulaire. */
  readonly formulaireTypeLabel = formulaireTypeLabel;
  itemExisteDansItems = false;

  notifTargets: Array<{
    key: string;
    label: string;
    icon: string;
    email: string;
    /** Nom utilisé dans la salutation du courriel (« Bonjour … »), si connu. */
    nom?: string | null;
    description: string;
    selected: boolean;
  }> = [];

  // Courriel de décision : expéditeur, lien et pièce jointe facultatifs.
  readonly expediteurs = EXPEDITEURS_COURRIEL;
  expediteur: Expediteur = 'acqmono';
  lienCourriel = '';
  pieceJointe: File | null = null;
  pieceJointeTropGrosse = false;

  private httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private location: Location,
    private http: HttpClient,
    private itemService: ItemFormulaireService,
    private reponsesService: ReponsesService,
    private authService: AuthService
  ) {
    this.form = this.fb.group({
      statut_acq:           [''],
      suivi_acq:            ['', Validators.required],
      note_acq:             [''],
      creation_notice_dtdm: [null],
      // Nouvel achat unique et Suggestion d'achat uniquement.
      bordereau_imprime:    ['Non'],
      // Suggestion d'achat uniquement : le formulaire usager ne collecte plus ces deux champs
      // (retirés — « à compléter par les ACQ »), ils sont donc saisis ici.
      categorie_document:   [''],
      format_support:       [''],
      // TDM – Choix de notice — même formulaire que la décision ACQ, onglet séparé seulement
      // dans le template (voir activeTab).
      note_dtdm:            [''],
      note_interne_dtdm:    [''],
      // Devenu un select (Vide/Complété) — plus de validateur de longueur nécessaire.
      catalogue:            [''],
      // PEB Tipasa numérique uniquement.
      lien_plateforme:        [''],
      acq_responsable_nom:    [''],
      description_plateforme: [''],
    });

    // Ressource électronique activée : la personne à aviser lors de l'activation est cochée.
    this.form.get('suivi_acq')!.valueChanges.subscribe(suivi => {
      if (!SUIVIS_RESSOURCE_ACTIVEE.includes(suivi)) return;
      const cible = this.notifTargets.find(t => t.key === 'personne');
      if (cible) cible.selected = true;
    });
  }

  goBack(): void {
    this.location.back();
  }

  ngOnInit(): void {
    this.routeSub = this.route.queryParamMap.subscribe(params => {
      const reponseIdParam = Number(params.get('reponse_id')) || null; // formulaire usager
      const legacyIdParam  = Number(params.get('id'))         || null; // compat ancien lien
      const itemIdParam    = Number(params.get('item_id'))    || null; // import / reponse-created

      // Onglet demandé dans l'URL ; sinon TDM – Choix de notice pour le profil TDM, Décision ACQ
      // pour les autres.
      const tab = params.get('tab');
      this.activeTab = tab === 'tdm' || tab === 'tri' || tab === 'acq' ? tab
                     : this.authService.isTdm ? 'tdm' : 'acq';

      this.reponseId           = null;
      this.itemId              = null;
      this.item                = null;
      this.errorMessage        = null;
      this.successMessage      = null;
      this.emailSent           = false;
      this.echecsEnvoi         = [];
      this.itemExisteDansItems = false;
      this.form.reset({
        statut_acq: '', suivi_acq: '', note_acq: '', creation_notice_dtdm: null,
        categorie_document: '', format_support: '', note_dtdm: '', note_interne_dtdm: '', catalogue: '',
        bordereau_imprime: 'Non',
      });

      if (!reponseIdParam && !legacyIdParam && !itemIdParam) {
        this.errorMessage = 'Paramètre manquant : reponse_id, id ou item_id';
        return;
      }

      this.loadingItem = true;

      if (itemIdParam) {
        // Import ou réponse déjà convertie : item dans tbl_items
        this.itemId              = itemIdParam;
        this.itemExisteDansItems = true;
        this.chargerItemDirectement(itemIdParam);

      } else if (reponseIdParam) {
        // Formulaire usager : créer l'item dans tbl_items puis charger
        this.reponseId = reponseIdParam;
        this.reponsesService.creerItem(reponseIdParam).subscribe({
          next: ({ item_id }) => {
            this.itemId              = item_id;
            this.itemExisteDansItems = true;
            this.chargerItemDirectement(item_id);
          },
          error: () => {
            this.loadingItem  = false;
            this.errorMessage = "Impossible de créer l'item depuis la réponse.";
          }
        });

      } else {
        // Compat : ancien paramètre ?id=X
        this.reponseId = legacyIdParam;
        this.reponsesService.getById(legacyIdParam!).subscribe({
          next: (reponse) => {
            if (reponse?.item_id_cree) {
              this.itemId = reponse.item_id_cree;
              this.itemService.getById(this.itemId!).subscribe({
                next: (resp) => {
                  this.loadingItem = false;
                  if (resp?.success && resp?.data) {
                    this.itemExisteDansItems = true;
                    this.item = resp.data;
                    this.patchFormFromItem(resp.data);
                  } else {
                    this.mapReponseToItem(reponse);
                  }
                },
                error: () => { this.loadingItem = false; this.mapReponseToItem(reponse); }
              });
            } else {
              this.loadingItem = false;
              this.mapReponseToItem(reponse);
            }
          },
          error: () => {
            this.loadingItem  = false;
            this.errorMessage = 'Impossible de charger la réponse.';
          }
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  /** Depuis l'écran de confirmation : réaffiche la décision avec les valeurs enregistrées
   *  (ex. pour corriger la note ou envoyer un autre courriel). */
  revenirDecision(): void {
    if (!this.itemId) return;
    this.successMessage      = null;
    this.errorMessage        = null;
    this.emailSent           = false;
    this.echecsEnvoi         = [];
    this.itemExisteDansItems = true;
    this.activeTab           = 'acq';
    this.loadingItem         = true;
    this.chargerItemDirectement(this.itemId);
  }

  private chargerItemDirectement(id: number): void {
    this.itemService.getById(id).subscribe({
      next: (resp) => {
        this.loadingItem = false;
        if (resp?.success && resp?.data) {
          this.item = resp.data;
          this.patchFormFromItem(resp.data);
        } else {
          this.errorMessage = 'Item introuvable.';
        }
      },
      error: () => {
        this.loadingItem = false;
        this.errorMessage = 'Impossible de charger l\'item.';
      }
    });
  }

  private patchFormFromItem(data: any): void {
    const acq = this.applyAcqDefaults(
      data.statut_bibliotheque, data.suivi_acq, data.statut_acq,
      data.creation_notice_dtdm, data.format_support
    );
    this.form.patchValue({
      statut_acq:           acq.statut_acq,
      suivi_acq:            acq.suivi_acq,
      note_acq:             data.note_acq || '',
      creation_notice_dtdm: acq.creation_notice_dtdm,
      categorie_document:   data.categorie_document || '',
      format_support:       data.format_support || '',
      note_dtdm:            data.note_dtdm || '',
      note_interne_dtdm:    data.note_interne_dtdm || '',
      catalogue:            data.catalogue || '',
      bordereau_imprime:    data.bordereau_imprime || 'Non',
      lien_plateforme:        data.lien_plateforme || '',
      acq_responsable_nom:    data.acq_responsable_nom || '',
      description_plateforme: data.description_plateforme || '',
    }, { emitEvent: false });
    this.buildNotifTargets();
  }

  // Une demande soumise (ou déjà matérialisée) avec statut_bibliotheque = "Soumettre aux ACQ"
  // doit afficher ses deux champs de décision ACQ pré-remplis à leur valeur "en attente"
  // respective, s'ils ne sont pas déjà renseignés (mêmes valeurs que ItemFormulaireComponent
  // et creerItemDepuisReponse côté backend).
  // creation_notice_dtdm suit la même logique de pré-remplissage : Oui si le format n'est pas
  // Électronique (Imprimé/support physique, Imprimé et électronique, Absent dans Mentor), Non si Électronique —
  // sans jamais écraser une valeur déjà renseignée (par l'usager ou une décision précédente).
  private applyAcqDefaults(
    statutBibliotheque: string | undefined,
    suiviActuel: string | undefined,
    statutActuel: string | undefined,
    creationNoticeActuelle: boolean | null | undefined,
    formatSupport: string | undefined
  ): { statut_acq: string; suivi_acq: string; creation_notice_dtdm: boolean | null } {
    const soumiseAuxAcq = statutBibliotheque === 'Soumettre aux ACQ';
    return {
      statut_acq: statutActuel || (soumiseAuxAcq ? 'En attente'                : ''), // dircolAcqStatutOptions
      suivi_acq:  suiviActuel  || (soumiseAuxAcq ? 'En attente de traitement' : ''), // dircolAcqSuiviOptions
      // formatSupport peut être encore vide pour une Suggestion d'achat (champ désormais
      // saisi par les ACQ, pas par l'usager) — dans ce cas on ne présume pas "Oui".
      creation_notice_dtdm: creationNoticeActuelle != null
        ? creationNoticeActuelle
        : (soumiseAuxAcq && formatSupport ? creationNoticeParDefaut(formatSupport) : null),
    };
  }

  private mapReponseToItem(r: any): void {
    // La colonne tbl_reponses.reponses peut arriver en string (TEXT) ou en objet (JSONB)
    const parsed = typeof r.reponses === 'string'
      ? (() => { try { return JSON.parse(r.reponses); } catch { return {}; } })()
      : (r.reponses || {});
    const bd   = parsed?.baseData    || {};
    const sd   = parsed?.specificData || {};
    const flat = (parsed && !parsed.baseData) ? parsed : {};
    const f = (b: any, s: any) => b || flat[s] || sd[s];
    const statutBibliotheque = bd.statut_bibliotheque || flat.statut_bibliotheque || sd.statut_bibliotheque;
    this.item = {
      formulaire_type:                r.type_formulaire,
      statut_bibliotheque:            statutBibliotheque,
      date_creation:                  r.dateA,
      demandeur:                      r.usager_nom,
      usager_courriel:                r.usager_courriel,
      reponse_id:                     r.id,
      saisie_par_nom:                 r.usager_nom,
      saisie_par_courriel:            r.usager_courriel,
      usager_statut:                  r.usager_statut,
      titre_document:                 bd.titre_document    || flat.titre_document    || sd.titre_document || '—',
      sous_titre:                     f(bd.sous_titre,      'sous_titre'),
      contenu_autochtone:             !!(bd.contenu_autochtone ?? flat.contenu_autochtone),
      editeur:                        f(bd.editeur,         'editeur'),
      isbn_issn:                      f(bd.isbn_issn,       'isbn_issn'),
      date_publication:               f(bd.date_publication,'date_publication'),
      format_support:                 f(bd.format_support,  'format_support'),
      categorie_document:             f(bd.categorie_document,'categorie_document'),
      bibliotheque:                   f(bd.bibliotheque,    'bibliotheque'),
      creation_notice_dtdm:           bd.creation_notice_dtdm ?? flat.creation_notice_dtdm ?? sd.creation_notice_dtdm,
      note_dtdm:                      f(bd.note_dtdm,       'note_dtdm'),
      note_interne_dtdm:              f(bd.note_interne_dtdm, 'note_interne_dtdm'),
      catalogue:                      f(bd.catalogue,       'catalogue'),
      fonds_budgetaire:               f(bd.fonds_budgetaire,'fonds_budgetaire'),
      fonds_sn_projet:                f(bd.fonds_sn_projet, 'fonds_sn_projet'),
      periode_couverte:               f(bd.periode_couverte,'periode_couverte'),
      source_information:             f(bd.source_information,'source_information'),
      prix_cad:                       f(bd.prix_cad,        'prix_cad'),
      devise_originale:               f(bd.devise_originale,'devise_originale'),
      prix_devise_originale:          f(bd.prix_devise_originale,'prix_devise_originale'),
      priorite_demande:               f(bd.priorite_demande,'priorite_demande'),
      localisation_emplacement:       f(bd.localisation_emplacement,'localisation_emplacement'),
      nombre_titres_inclus:           f(bd.nombre_titres_inclus,'nombre_titres_inclus'),
      nombre_utilisateurs:            f(bd.nombre_utilisateurs,'nombre_utilisateurs'),
      format_pret_numerique:          f(bd.format_pret_numerique,'format_pret_numerique'),
      lien_plateforme:                f(bd.lien_plateforme, 'lien_plateforme'),
      acq_responsable_nom:            f(bd.acq_responsable_nom, 'acq_responsable_nom'),
      description_plateforme:         f(bd.description_plateforme, 'description_plateforme'),
      personne_a_aviser_nom:          f(bd.personne_a_aviser_nom,'personne_a_aviser_nom'),
      personne_a_aviser_courriel:     f(bd.personne_a_aviser_courriel,'personne_a_aviser_courriel'),
      personne_aviser_disponible:     f(bd.personne_aviser_disponible,'personne_aviser_disponible'),
      usager_aviser_reservation:      bd.usager_aviser_reservation || flat.usager_aviser_reservation || sd.usager_aviser_reservation,
      usager_aviser_activation:       bd.usager_aviser_activation  || flat.usager_aviser_activation  || sd.usager_aviser_activation,
      note_commentaire:               f(bd.note_commentaire,'note_commentaire'),
      auteur:                         flat.auteur           || bd.auteur,
      usager_faculte:                 flat.usager_faculte   || sd.usager_faculte,
      bibliothecaire_disciplinaire:   flat.bibliothecaire_disciplinaire || sd.bibliothecaire_disciplinaire,
      courriel_tierce_personne:       flat.courriel_tierce_personne || sd.courriel_tierce_personne,
      type_document:                  flat.type_document || sd.type_document,
      edition:                        flat.edition || sd.edition,
      date_requise_cours:             flat.date_requise_cours || sd.date_requise_cours,
      note_usager:                    flat.note_usager       || sd.note_usager,
      aviser_reservation:             flat.aviser_reservation ?? sd.aviser_reservation,
      aviser_reception:               flat.aviser_reception   ?? sd.aviser_reception,
      acq_isbn:                       flat.acq_isbn           || sd.acq_isbn,
      quantite:                       sd.quantite,
      prix_unitaire_devise:           sd.prix_unitaire_devise,
      projets_speciaux:               sd.projets_speciaux,
      type_monographie:               sd.type_monographie    || bd.type_monographie,
      reserve_cours:                  sd.reserve_cours ?? flat.reserve_cours,
      reserve_cours_sigle:            sd.reserve_cours_sigle || flat.reserve_cours_sigle,
      reserve_cours_session:          sd.reserve_cours_session || flat.reserve_cours_session,
      reserve_cours_enseignant:       sd.reserve_cours_enseignant || flat.reserve_cours_enseignant,
      bordereau_imprime:              sd.bordereau_imprime,
      precision_demande:              sd.precision_demande,
      numero_oclc:                    sd.numero_oclc,
      date_debut_abonnement:          sd.date_debut_abonnement,
      gobi_vu_format_numerique:       sd.gobi_vu_format_numerique,
      gobi_version_moins_365_usd:     sd.gobi_version_moins_365_usd,
      libraires_version_moins_500_cad: sd.libraires_version_moins_500_cad,
      reference_tipasa:               sd.reference_tipasa,
      reference_usager:               sd.reference_usager,
      besoin_specifique_format:       sd.besoin_specifique_format,
      permalien_sofia:                sd.permalien_sofia,
      exemplaire_detenu:              sd.exemplaire_detenu,
      exemplaire_electronique_detenu: sd.exemplaire_electronique_detenu,
      fournisseur_contacte_sans_succes: sd.fournisseur_contacte_sans_succes,
      verification_caeb:              sd.verification_caeb,
      verification_sqla:              sd.verification_sqla,
      verification_emma:              sd.verification_emma,
      // Tri par l'équipe TechDoc (suggestion publique) — déjà sur r (SELECT r.* dans
      // ReponsesModel.findById), simple passthrough.
      tri_statut:                     r.tri_statut,
      tri_commentaire:                r.tri_commentaire,
      tri_raison_refus:               r.tri_raison_refus,
      tri_par:                        r.tri_par,
      tri_par_nom:                    r.tri_par_nom,
      tri_date:                       r.tri_date,
      // Suivi TechDoc saisi avec la décision de tri — reporté dans tbl_reponses.reponses
      // (voir decisionTri, controllers/reponses.js) tant que l'item n'est pas créé.
      usager_nom:                     flat.usager_nom || sd.usager_nom || r.usager_nom,
      bibliotheque_note_interne:      f(bd.bibliotheque_note_interne, 'bibliotheque_note_interne'),
      techdoc_suggestion_transmise:   flat.techdoc_suggestion_transmise ?? sd.techdoc_suggestion_transmise,
      techdoc_tri_notes:              flat.techdoc_tri_notes || sd.techdoc_tri_notes,
    } as Item;
    const acq = this.applyAcqDefaults(
      statutBibliotheque, undefined, undefined,
      this.item.creation_notice_dtdm, this.item.format_support
    );
    this.form.patchValue({
      statut_acq:           acq.statut_acq,
      suivi_acq:            acq.suivi_acq,
      creation_notice_dtdm: acq.creation_notice_dtdm,
      categorie_document:   this.item.categorie_document || '',
      format_support:       this.item.format_support || '',
      note_dtdm:            this.item.note_dtdm || '',
      note_interne_dtdm:    this.item.note_interne_dtdm || '',
      catalogue:            this.item.catalogue || '',
      bordereau_imprime:    (this.item as any).bordereau_imprime || 'Non',
      lien_plateforme:        this.item.lien_plateforme || '',
      acq_responsable_nom:    (this.item as any).acq_responsable_nom || '',
      description_plateforme: (this.item as any).description_plateforme || '',
    }, { emitEvent: false });
    this.buildNotifTargets();
  }

  private buildItemPayload(suivi_acq: string, note_acq: string | null): Record<string, any> {
    const i = this.item as any;

    // Colonnes de tbl_items uniquement (baseData commun à tous les formulaires)
    const baseKeys = [
      'formulaire_type', 'titre_document', 'sous_titre', 'contenu_autochtone', 'demandeur',
      'editeur', 'isbn_issn', 'date_publication', 'categorie_document',
      'format_support', 'priorite_demande', 'bibliotheque',
      'localisation_emplacement', 'creation_notice_dtdm', 'catalogue', 'note_dtdm', 'note_interne_dtdm',
      'fonds_budgetaire', 'fonds_sn_projet', 'periode_couverte',
      'source_information', 'prix_cad', 'devise_originale', 'prix_devise_originale',
      'nombre_titres_inclus', 'nombre_utilisateurs', 'lien_plateforme',
      'acq_responsable_nom', 'description_plateforme',
      'format_pret_numerique', 'personne_a_aviser_nom', 'personne_a_aviser_courriel', 'personne_aviser_disponible',
      'note_commentaire'
    ];

    const payload: Record<string, any> = { suivi_acq, note_acq };
    baseKeys.forEach(k => { if (i[k] != null) { payload[k] = i[k]; } });

    // specificData → routé par le backend vers la bonne sous-table
    const specificData = this.buildSpecificData();
    if (specificData) { payload['specificData'] = specificData; }

    return payload;
  }

  private buildSpecificData(): Record<string, any> | null {
    const i = this.item as any;
    let keys: string[] = [];

    if (this.isNouvelAchat) {
      keys = [
        'quantite', 'prix_unitaire_devise', 'projets_speciaux', 'type_monographie', 'format_electronique',
        'reserve_cours', 'reserve_cours_sigle', 'reserve_cours_session', 'reserve_cours_enseignant',
        'usager_aviser_reservation', 'usager_aviser_activation', 'bordereau_imprime'
      ];
    } else if (this.isModificationCcol) {
      keys = ['precision_demande', 'numero_oclc', 'date_debut_abonnement', 'usager_aviser_reservation', 'usager_aviser_activation'];
    } else if (this.isNouvelAbonnement) {
      keys = ['date_debut_abonnement', 'type_monographie', 'usager_aviser_reservation', 'usager_aviser_activation'];
    } else if (this.isPebTipasa) {
      keys = ['gobi_vu_format_numerique', 'gobi_version_moins_365_usd', 'libraires_version_moins_500_cad', 'reference_tipasa', 'type_monographie'];
    } else if (this.isAccessibilite) {
      keys = [
        'reference_usager', 'besoin_specifique_format', 'permalien_sofia', 'type_monographie',
        'exemplaire_detenu', 'exemplaire_electronique_detenu', 'fournisseur_contacte_sans_succes',
        'verification_caeb', 'verification_sqla', 'verification_emma'
      ];
    } else if (this.isSuggestion) {
      keys = [
        'auteur', 'usager_nom', 'usager_statut', 'usager_faculte', 'usager_courriel',
        'date_requise_cours', 'note_usager', 'bibliothecaire_disciplinaire',
        'aviser_reservation', 'aviser_reception', 'acq_isbn', 'bordereau_imprime'
      ];
    }

    if (!keys.length) { return null; }
    const sd: Record<string, any> = {};
    keys.forEach(k => { if (i[k] != null) { sd[k] = i[k]; } });
    return Object.keys(sd).length ? sd : null;
  }

  /** Vrai si l'item est réparti entre plusieurs fonds budgétaires (fonds partagés,
   *  ≥ 2 lignes dans tbl_items_fonds) — sinon fonds_budgetaire/devise_originale/
   *  prix_devise_originale/prix_cad (tbl_items) restent la seule source à afficher. */
  get estFondsPartage(): boolean {
    return (this.item?.fonds_repartition?.length ?? 0) > 1;
  }

  /** Une ligne formatée par fonds — utilisée à la place des champs plats quand
   *  estFondsPartage est vrai (voir usager-profil.component.ts, même logique). */
  get repartitionAffichage(): string[] {
    return (this.item?.fonds_repartition ?? []).map((l, i) => {
      const prix = l.prix_devise_originale != null ? Number(l.prix_devise_originale).toFixed(2) : '—';
      const cad  = l.prix_cad != null ? Number(l.prix_cad).toFixed(2) : '—';
      return `${l.fonds_budgetaire} — ${l.pourcentage} % — ${prix} ${l.devise_originale} → ${cad} $ CAD`;
    });
  }

  get formulaireType(): string { return this.item?.formulaire_type || ''; }
  get isNouvelAchat()      { return this.formulaireType === 'Nouvel achat unique'; }
  get isModificationCcol() { return this.formulaireType === 'Modification et CCOL'; }
  get isNouvelAbonnement() { return this.formulaireType === 'Nouvel abonnement'; }
  get isPebTipasa()        { return this.formulaireType === 'PEB Tipasa numérique'; }
  get isAccessibilite()    { return this.formulaireType === 'Requête ACQ Accessibilité'; }
  get suivisAcq(): string[] { return suivisAcqPourType(this.formulaireType, this.form?.get('suivi_acq')?.value); }
  get isSuggestion()       { return this.formulaireType.includes('Suggestion'); }

  get typeHeaderColor(): string {
    const colors: Record<string, string> = {
      'Nouvel achat unique':          'var(--form-achat)',
      'Modification et CCOL':         'var(--form-ccol)',
      'Nouvel abonnement':            'var(--form-abo)',
      'PEB Tipasa numérique':         'var(--form-peb)',
      'Requête ACQ Accessibilité':    'var(--form-acces)',
      "Suggestion d'achat - Usager":  'var(--form-suggest)',
    };
    return colors[this.formulaireType] || 'var(--light-gray)';
  }

  activeInfoTab: 'base' | 'details' = 'base';
  showDetailModal = false;

  get hasSpecificTab(): boolean {
    return this.isNouvelAchat || this.isModificationCcol ||
           this.isNouvelAbonnement || this.isPebTipasa ||
           this.isAccessibilite || this.isSuggestion;
  }

  get typeIcon(): string {
    return formulaireTypeIcon(this.formulaireType);
  }

  /** Onglet TDM sur un item existant : les champs ACQ obligatoires (ex. Suivi ACQ, vide tant
   *  que la demande n'est pas soumise) ne bloquent pas l'enregistrement des champs TDM ; vides,
   *  ils sont ignorés par le backend. */
  get peutEnregistrer(): boolean {
    return this.form.valid || (this.ongletActif === 'tdm' && this.itemExisteDansItems);
  }

  submitForm(sendEmail = false): void {
    if (!this.peutEnregistrer || (!this.reponseId && !this.itemId)) {
      this.form.markAllAsTouched();
      this.errorMessage = 'Veuillez remplir tous les champs requis.';
      return;
    }

    this.submitting = true;
    this.errorMessage = null;
    this.successMessage = null;

    const statut_acq = this.form.get('statut_acq')?.value || null;
    const suivi_acq  = this.form.get('suivi_acq')?.value;
    const note_acq   = this.form.get('note_acq')?.value   || null;
    const creation_notice_dtdm = this.form.get('creation_notice_dtdm')?.value ?? null;
    const categorie_document = this.form.get('categorie_document')?.value || null;
    const format_support     = this.form.get('format_support')?.value     || null;
    const note_dtdm  = this.form.get('note_dtdm')?.value   || null;
    const note_interne_dtdm = this.form.get('note_interne_dtdm')?.value || null;
    const catalogue  = this.form.get('catalogue')?.value   || null;
    // bordereau_imprime appartient à tbl_nouvel_achat_unique / tbl_suggestion_achat (specificData),
    // pas à tbl_items — on l'ajoute à specificData après coup pour que la valeur du formulaire
    // (pas l'ancienne valeur de this.item) soit bien celle envoyée.
    const bordereau_imprime = (this.isNouvelAchat || this.isSuggestion)
      ? (this.form.get('bordereau_imprime')?.value || null)
      : null;
    // Décision ACQ — PEB Tipasa numérique uniquement.
    const lien_plateforme        = this.isPebTipasa ? (this.form.get('lien_plateforme')?.value || null)        : null;
    const acq_responsable_nom    = this.isPebTipasa ? (this.form.get('acq_responsable_nom')?.value || null)    : null;
    const description_plateforme = this.isPebTipasa ? (this.form.get('description_plateforme')?.value || null) : null;

    const specificDataBase = this.buildSpecificData();
    const specificData = bordereau_imprime != null
      ? { ...(specificDataBase || {}), bordereau_imprime }
      : specificDataBase;

    const request$ = this.itemExisteDansItems
      ? this.http.put<{ success: boolean; message?: string; data?: { item_id?: number } }>(
          `${environment.apiUrl}/items/save/${this.itemId}`,
          {
            item_id: this.itemId, statut_acq, suivi_acq, note_acq, creation_notice_dtdm,
            categorie_document, format_support, note_dtdm, note_interne_dtdm, catalogue,
            lien_plateforme, acq_responsable_nom, description_plateforme,
            // Requis par le backend pour router specificData (ex. bordereau_imprime) vers
            // la bonne table spécifique (tbl_nouvel_achat_unique / tbl_suggestion_achat, etc.).
            formulaire_type: this.item?.formulaire_type,
            ...(specificData ? { specificData } : {})
          },
          this.httpOptions
        )
      : this.http.post<{ success: boolean; message?: string; data?: { item_id?: number } }>(
          `${environment.apiUrl}/items/add`,
          { ...this.buildItemPayload(suivi_acq, note_acq), creation_notice_dtdm, categorie_document, format_support, note_dtdm, note_interne_dtdm, catalogue, lien_plateforme, acq_responsable_nom, description_plateforme, statut_acq, reponse_id: this.reponseId, ...(specificData ? { specificData } : {}) },
          this.httpOptions
        );

    request$.subscribe({
      next: (response) => {
        this.submitting = false;
        if (response.success) {
          // Item créé à l'enregistrement : son numéro sert de référence dans le courriel.
          if (!this.itemId && response.data?.item_id) this.itemId = response.data.item_id;
          this.successMessage = 'Décision enregistrée avec succès !';
          // Synchroniser tbl_reponses pour que les notifications header disparaissent
          if (this.reponseId) {
            this.reponsesService.updateReponseStatut(this.reponseId, { statut_acq, suivi_acq })
              .subscribe({ error: err => console.warn('[statut-decision] sync reponse statut:', err) });
          }
          this.reponsesService.triggerPendingRefresh();

          // Pas de redirection automatique : l'écran de confirmation propose de revenir à la
          // décision ou à la liste (voir revenirDecision).
          if (sendEmail && this.peutEnvoyerCourriel && this.peutEnvoyer) {
            this.envoiEnCours = true;
            this.envoyerCourrielDecision(statut_acq, suivi_acq, note_acq).subscribe(echecs => {
              this.envoiEnCours = false;
              this.echecsEnvoi  = echecs;
              this.emailSent    = echecs.length < this.destinatairesChoisis.length;
            });
          }
        } else {
          this.errorMessage = response.message || "Erreur lors de l'enregistrement.";
        }
      },
      error: (err) => {
        this.submitting = false;
        this.errorMessage = err.status === 0
          ? 'Impossible de joindre le serveur. Vérifiez que le backend est démarré.'
          : `Erreur ${err.status} : ${err.error?.message || err.message}`;
      }
    });
  }

  buildNotifTargets(): void {
    this.notifTargets = [];
    this.lienCourriel = '';
    this.pieceJointe = null;
    this.pieceJointeTropGrosse = false;
    if (!this.item) return;

    // Fonds PE (périodiques) : acqperi ; sinon acqmono.
    this.expediteur = /^PE/i.test(this.item.fonds_budgetaire || '') ? 'acqperi' : 'acqmono';

    // Demandeur coché par défaut ; les autres destinataires sont à cocher au besoin.
    const saisieCourriel = this.item.saisie_par_courriel || this.item.usager_courriel;
    if (saisieCourriel) {
      this.notifTargets.push({
        key: 'saisie', label: 'Demandeur', icon: 'bi-person-fill',
        email: saisieCourriel,
        nom: this.item.saisie_par_nom || this.item.demandeur,
        description: 'Personne qui a saisi la demande',
        selected: true
      });
    }

    if (this.item.bibliothecaire_disciplinaire) {
      this.notifTargets.push({
        key: 'bib-disciplinaire', label: 'Bibliothécaire disciplinaire', icon: 'bi-mortarboard-fill',
        email: this.item.bibliothecaire_disciplinaire,
        description: 'Bibliothécaire responsable de la discipline',
        selected: false
      });
    }

    const hasReservation = (this.isNouvelAchat || this.isNouvelAbonnement || this.isModificationCcol)
                           && !!this.item.usager_aviser_reservation
                           && this.item.usager_aviser_reservation !== saisieCourriel;
    if (hasReservation) {
      this.notifTargets.push({
        key: 'reservation', label: 'Aviser — Réservation', icon: 'bi-bookmark-fill',
        email: this.item.usager_aviser_reservation!,
        description: 'Notifier lors de la mise en réservation',
        selected: false
      });
    }

    // Aviser activation — si le champ est renseigné (Nouvel achat + Nouvel abonnement + Modification CCOL + Accessibilité)
    if ((this.isNouvelAchat || this.isNouvelAbonnement || this.isModificationCcol || this.isAccessibilite)
        && this.item.usager_aviser_activation) {
      this.notifTargets.push({
        key: 'activation', label: 'Aviser — Activation', icon: 'bi-lightning-fill',
        email: this.item.usager_aviser_activation,
        description: 'Notifier lors de l\'activation de la ressource',
        selected: false
      });
    }

    if (this.item.personne_aviser_disponible) {
      this.notifTargets.push({
        key: 'disponible', label: 'Bibliothèque : Personne à aviser lorsque le document est disponible', icon: 'bi-box-seam',
        email: this.item.personne_aviser_disponible,
        description: 'Notifier lorsque le document est disponible en bibliothèque',
        selected: false
      });
    }

    if (this.item.personne_a_aviser_courriel) {
      this.notifTargets.push({
        key: 'personne', label: 'Bibliothèque : Personne à aviser lors de l\'activation', icon: 'bi-person-badge-fill',
        email: this.item.personne_a_aviser_courriel,
        description: 'Notifier lors de l\'activation de la ressource',
        selected: SUIVIS_RESSOURCE_ACTIVEE.includes(this.form.get('suivi_acq')?.value)
      });
    }
  }

  /** Informations de la demande reprises dans le courriel (voir CHAMPS_COURRIEL_DEMANDE). */
  get detailsCourriel(): { label: string; value: string }[] {
    const item = this.item as Record<string, any> | null;
    if (!item) return [];
    return CHAMPS_COURRIEL_DEMANDE
      .filter(k => item[k] != null && String(item[k]).trim() !== '')
      .map(k => ({ label: LIBELLES_COURRIEL_DEMANDE[k] || FIELD_LABELS[k] || k, value: String(item[k]) }));
  }

  get lienCourrielInvalide(): boolean {
    const v = this.lienCourriel.trim();
    return !!v && !URL_RE.test(v);
  }

  choisirPieceJointe(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fichier = input.files?.[0] || null;
    this.pieceJointeTropGrosse = !!fichier && fichier.size > PJ_TAILLE_MAX;
    if (this.pieceJointeTropGrosse) input.value = '';
    this.pieceJointe = this.pieceJointeTropGrosse ? null : fichier;
  }

  retirerPieceJointe(input: HTMLInputElement): void {
    input.value = '';
    this.pieceJointe = null;
    this.pieceJointeTropGrosse = false;
  }

  /** Envoi du courriel à l'usager : Admin et SuperAdmin seulement (le TDM enregistre sans
   *  courriel). Même règle côté backend (POST /courriels/decision). */
  get peutEnvoyerCourriel(): boolean { return this.authService.isAdmin; }

  get destinatairesChoisis() {
    return this.notifTargets.filter(t => t.selected);
  }

  get hasNotifEmail(): boolean {
    return this.destinatairesChoisis.length > 0;
  }

  /** Bouton « Enregistrer et envoyer le courriel ». */
  get peutEnvoyer(): boolean {
    return this.hasNotifEmail && !this.lienCourrielInvalide;
  }

  /** Envoi par le backend (POST /courriels/decision), qui journalise chaque courriel puis
   *  appelle n8n — un appel par destinataire coché. Émet la liste des adresses en échec. */
  private envoyerCourrielDecision(statut_acq: string | null, suivi_acq: string, note_acq: string | null): Observable<string[]> {
    const choisis = this.destinatairesChoisis;
    // Suggestion publique triée (acceptée ou refusée — avis) : copie du suivi final à l'équipe
    // de tri, avec le courriel au demandeur (cible 'saisie').
    const suggestionTriee = this.item?.tri_statut === 'accepte' || this.item?.tri_statut === 'refuse';
    const fichier = this.pieceJointe;
    const pieceJointe$: Observable<{ nom: string; type: string; contenu: string } | null> = fichier
      ? from(lireBase64(fichier)).pipe(map(contenu => ({ nom: fichier.name, type: fichier.type, contenu })))
      : of(null);

    return pieceJointe$.pipe(
      switchMap(piece_jointe => this.http.post<{ resultats: { email: string; ok: boolean }[] }>(
        `${environment.apiUrl}/courriels/decision`,
        {
          reponse_id:        this.reponseId ?? this.item?.reponse_id ?? null,
          // Numéro de référence affiché dans le courriel (numéro de l'item).
          item_id:           this.itemId,
          statut_acq,
          suivi_acq,
          note_acq,
          titre_document:    this.item?.titre_document,
          type_formulaire:   this.item?.formulaire_type,
          aviser_equipe_tri: suggestionTriee,
          expediteur:        this.expediteur,
          details:           this.detailsCourriel,
          lien:              this.lienCourriel.trim() || null,
          piece_jointe,
          destinataires:     choisis.map(t => ({
            key: t.key, label: t.label, nom: t.nom || null,
            // Saisie « a@x; b@y » → « a@x, b@y » pour le nœud courriel n8n.
            email: courrielsPourEnvoi(t.email),
          })),
        },
        this.httpOptions)),
      map(res => (res.resultats || []).filter(r => !r.ok)
        .map(r => choisis.find(t => courrielsPourEnvoi(t.email) === r.email)?.email || r.email)),
      catchError(err => {
        console.warn('[courriels/decision]', err);
        return of(choisis.map(t => t.email));
      })
    );
  }

  // ═══════════════════════════════════════════════════════════
  // IMPRESSION DU BORDEREAU — mécanisme partagé, voir lib/PrintBordereau.ts.
  // ═══════════════════════════════════════════════════════════
  imprimerBordereau(): void {
    if (!this.item) return;

    const fenetre = ouvrirFenetreImpression();
    if (!fenetre) {
      this.errorMessage = "Impossible d'ouvrir la fenêtre d'impression : vérifiez que les fenêtres popup sont autorisées pour ce site.";
      return;
    }

    const statutForm         = this.form.get('statut_acq')?.value;
    const suiviForm          = this.form.get('suivi_acq')?.value;
    const noteAcqForm        = this.form.get('note_acq')?.value;
    const creationNoticeForm = this.form.get('creation_notice_dtdm')?.value;
    const bordereauForm      = (this.isNouvelAchat || this.isSuggestion)
      ? this.form.get('bordereau_imprime')?.value
      : null;
    const catalogueForm      = this.form.get('catalogue')?.value;
    const noteDtdmForm       = this.form.get('note_dtdm')?.value;
    const noteInterneForm    = this.form.get('note_interne_dtdm')?.value;

    const rangeesSupplementaires = [
      ...(statutForm ? [{ label: 'ACQ — Statut de la demande', value: statutForm }] : []),
      ...(suiviForm  ? [{ label: 'ACQ — Suivi de la demande',  value: suiviForm  }] : []),
      ...(noteAcqForm ? [{ label: 'ACQ — Note / Commentaire', value: noteAcqForm }] : []),
      ...(creationNoticeForm != null
        ? [{ label: 'ACQ — Création de notice TDM', value: creationNoticeForm ? 'Oui' : 'Non' }]
        : []),
      ...(bordereauForm ? [{ label: 'ACQ — Bordereau imprimé', value: bordereauForm }] : []),
      ...(noteDtdmForm  ? [{ label: 'TDM — Numéro OCLC', value: noteDtdmForm }] : []),
      ...(noteInterneForm ? [{ label: 'TDM — Note interne', value: noteInterneForm }] : []),
      ...(catalogueForm ? [{ label: 'TDM — Suivi Catalogage', value: catalogueForm }] : []),
    ];

    // Les données de l'item sont déjà en mémoire (this.item) — pas d'appel réseau requis.
    ecrireImpressionBordereau(fenetre, this.item, rangeesSupplementaires, this.itemId ?? this.reponseId);
  }
}
