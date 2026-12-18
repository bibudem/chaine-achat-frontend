import { TranslateService } from '@ngx-translate/core';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs/operators';
import { ReponsesService } from '../../../../services/reponses.service';
import { BibliothequesService } from '../../../../services/bibliotheques.service';
import { AuthService } from '../../../../services/auth.service';
import { STATUTS_BIBLIOTHEQUE_SUGGESTION, STATUTS_BIBLIOTHEQUE_SUGGESTION_REFUS, TYPES_DOCUMENT_SUGGESTION,
         categorieDepuisTypeDocument, typeDocumentDeSuggestion, STATUT_SUGGESTION_RECUE, STATUT_SUGGESTION_REFUSEE, RAISON_REFUS_AUTRE } from '../../../../lib/ListeChoixOptions';
import { IDENTIFIANT_MAX, nettoyerIdentifiant } from '../../../../lib/IdentifiantDocument';

/** Refuse un texte composé uniquement d'espaces (le backend le traiterait comme vide). */
const espacesSeulsInterdits = (c: AbstractControl): ValidationErrors | null =>
  typeof c.value === 'string' && c.value.length && !c.value.trim() ? { required: true } : null;

@Component({
  selector: 'app-suggestion-public',
  templateUrl: './suggestion-public.component.html',
  styleUrls: ['./suggestion-public.component.css']
})
export class SuggestionPublicComponent implements OnInit {
  form!: FormGroup;
  submitted        = false;
  success          = false;
  error            = false;
  isLoading        = false;
  showSigleCours   = false;
  editId: number | null = null;

  /** Suggestion publique triée par l'équipe TechDoc (/usager/tri), ouverte ici avec
   *  ?id=&tri=1 pour être complétée puis soumise aux ACQ. Le demandeur reste la personne de
   *  la communauté UdeM qui l'a envoyée (c'est elle qui sera avisée de la décision ACQ), pas
   *  le membre de l'équipe connecté. */
  triMode = false;
  /** Avis de tri (Oui/Non) de l'équipe TechDoc, rappelé dans la section « TechDoc Tri » : un
   *  refus n'empêche pas de compléter ni de soumettre — la décision finale revient aux ACQ. */
  avisTri: { statut: 'accepte' | 'refuse'; raison: string | null; par: string | null; date: string | null } | null = null;
  /** Suggestion déjà fermée au statut « Suggestion refusée ». */
  refusEnvoye = false;

  /** Lecture seule : rôle autre que l'équipe de tri ou un Admin, ou suggestion déjà fermée
   *  (le backend refuse aussi la modification). */
  get lectureSeule(): boolean { return this.triMode && (!this.authService.canTrier || this.refusEnvoye); }

  /** « Suggestion refusée » n'est offert que pour un refus au tri. */
  get peutRefuserSuggestion(): boolean { return this.triMode && this.avisTri?.statut === 'refuse'; }

  get refusSelectionne(): boolean {
    return this.form?.get('statut_bibliotheque')?.value === STATUT_SUGGESTION_REFUSEE;
  }

  get peutEnvoyer(): boolean {
    return this.exigeTousLesChamps || (this.refusSelectionne && this.peutRefuserSuggestion);
  }

  /** Champs obligatoires seulement quand la demande est soumise aux ACQ (marqués « (*) » en
   *  gris en brouillon), comme les autres formulaires. */
  get exigeTousLesChamps(): boolean {
    return this.form?.get('statut_bibliotheque')?.value === 'Soumettre aux ACQ';
  }
  private readonly CHAMPS_REQUIS = [
    'priorite_demande', 'usager_nom', 'statut', 'usager_faculte', 'bibliotheque',
    'bibliothecaire_disciplinaire', 'titre_document', 'type_document', 'auteur',
  ];

  /** Refus « Autre » : le commentaire pour les ACQ précise la raison et devient obligatoire. */
  get commentaireTriObligatoire(): boolean {
    return this.avisTri?.statut === 'refuse' && this.avisTri.raison === RAISON_REFUS_AUTRE;
  }

  /** Section « TechDoc Tri » : modifiable par l'équipe de tri seulement. */
  get peutSuiviTri(): boolean { return this.authService.canSuiviTri; }

  /** Suggestions de saisie réservées au personnel (la communauté UdeM ne voit pas les demandes). */
  suggestionsPour(champ: string): string { return this.authService.isPersonnel ? champ : ''; }
  private demandeurOrigine: { nom: string; courriel: string } | null = null;
  /** Catégorie de document d'origine (suggestion du site Web) : conservée si le type de
   *  document ne permet pas de la déduire (voir categorieDepuisTypeDocument). */
  private categorieDocumentOrigine: string | null = null;
  readonly typesDocument = TYPES_DOCUMENT_SUGGESTION;

  derniereTitre    = '';
  derniereCourriel = '';

  fichiersJoints: File[] = [];
  onFichiersJointsChange(fichiers: File[]): void {
    this.fichiersJoints = fichiers;
  }

  /** Envoie les pièces jointes accumulées vers la réponse une fois son id connu.
   *  `onDone` est appelé une fois l'envoi terminé (succès ou échec) — la navigation
   *  attend ce résultat pour pouvoir avertir l'usager en cas d'échec, plutôt que de
   *  naviguer immédiatement vers une page où l'erreur ne serait plus jamais visible. */
  private uploaderPiecesJointes(reponseId: number, onDone: (echec: boolean) => void): void {
    if (!this.fichiersJoints.length) { onDone(false); return; }
    this.reponsesService.uploaderPiecesJointes(reponseId, this.fichiersJoints).subscribe({
      next: () => onDone(false),
      error: (err) => { console.error('[SuggestionPublic] uploaderPiecesJointes:', err); onDone(true); }
    });
  }

  /** Chargée dynamiquement — voir Configuration > Bibliothèques. Ce formulaire de suggestion
   *  n'a jamais proposé les unités internes/administratives (pas de public à qui suggérer un
   *  achat) — on les retire de la liste commune plutôt que d'élargir silencieusement ce
   *  formulaire à des unités qui n'ont pas de sens ici. */
  private readonly UNITES_INTERNES_EXCLUES = ['Direction générale', 'Prêt entre bibliothèques', 'Service du catalogage'];
  bibliotheques: string[] = [];

  priorites: string[] = ['Régulier', 'Prioritaire', 'Urgent'];

  // Inclut « Suggestion d’achat reçue » ; « Suggestion refusée » s'ajoute pour un refus au tri
  // (voir loadDemande).
  statusOptions: readonly { valeur: string; libelle: string }[] = STATUTS_BIBLIOTHEQUE_SUGGESTION;

  constructor(
    private fb: FormBuilder,
    private reponsesService: ReponsesService,
    private route: ActivatedRoute,
    private router: Router,
    private bibliothequesService: BibliothequesService,
    private authService: AuthService,
    private translate: TranslateService
  ) {}

  /** Applique les droits après le chargement : tout en lecture seule, ou seulement la section
   *  « TechDoc Tri » (getRawValue conserve les valeurs des champs désactivés). */
  private appliquerDroits(): void {
    if (this.lectureSeule) { this.form.disable(); return; }
    // « Transmise en bibliothèque » : cochée automatiquement à la décision de tri (backend),
    // modifiable ensuite par l'équipe de tri et les Admin.
    if (!this.authService.canTrier) this.form.get('techdoc_suggestion_transmise')!.disable();
    if (!this.peutSuiviTri) {
      this.form.get('techdoc_tri_notes')!.disable();
      this.form.get('tri_commentaire')!.disable();
    }
  }

  ngOnInit(): void {
    const nom      = `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim();
    const statut   = sessionStorage.getItem('groupeAdmin')   ?? '';
    const courriel = sessionStorage.getItem('courrielAdmin') ?? '';

    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || [])
        .map(b => b.nom)
        .filter(nom => !this.UNITES_INTERNES_EXCLUES.includes(nom));
    });

    this.form = this.fb.group({
      nom:                          [{ value: nom, disabled: true },      Validators.required],
      courriel:                     [{ value: courriel, disabled: true }, [Validators.required, Validators.email]],
      copieCourriel:                [true],
      // Obligatoires à la soumission aux ACQ seulement : voir appliquerValidationConditionnelle.
      priorite_demande:             ['Urgent'],
      usager_nom:                   [''],
      statut:                       [statut],
      usager_faculte:               [''],
      bibliotheque:                 [''],
      bibliothecaire_disciplinaire: ['', Validators.email],
      titre_document:               [''],
      sous_titre:                   [''],
      type_document:                [''],
      edition:                      [''],
      auteur:                       [''],
      editeur:                      [''],
      date_publication:             [''],
      source_information:           ['', Validators.pattern('https?://.+')],
      isbn_issn:                    ['', Validators.maxLength(IDENTIFIANT_MAX)],
      note_usager:                  [''],
      // Optionnel : courriel @umontreal.ca de l'usager pour qui la suggestion est saisie.
      courriel_tierce_personne:     ['', Validators.pattern(/^[^@\s]+@umontreal\.ca$/i)],
      aviser_reservation:           [false],
      // Toujours activé : le demandeur et le/la bibliothécaire disciplinaire sont
      // systématiquement avisés à la réception d'une suggestion d'achat — pas un choix de
      // l'usager (voir formulaire_Suggestion d'achats usagers_2026-09-28.pdf, section
      // Réservation).
      aviser_reception:             [{ value: true, disabled: true }],
      date_requise_cours:           [''],
      reserve_cours:                [false],
      reserve_cours_sigle:          [{ value: '', disabled: true }],
      reserve_cours_session:        [{ value: '', disabled: true }],
      reserve_cours_enseignant:     [{ value: '', disabled: true }],
      statut_bibliotheque:          ['Saisie en cours - En attente'],
      bibliotheque_note_interne:             ['', Validators.maxLength(1000)],
      // Onglet « TechDoc Tri » (voir item-formulaire.component.ts, même champs) — réservé à
      // l'usage des technicien(ne)s responsables du tri des suggestions d'achat.
      techdoc_suggestion_transmise: [false],
      techdoc_tri_notes:            [''],
      // Commentaire de la décision de tri pour les ACQ (tbl_reponses.tri_commentaire, pas dans
      // le JSON des réponses) — affiché seulement pour une suggestion publique triée.
      tri_commentaire:              ['', Validators.maxLength(2000)],
    }, { validators: this.anneeOuSourceValidator });

    this.form.get('reserve_cours')!.valueChanges.subscribe(val => {
      this.showSigleCours = val;
      const toggle = (ctrl: string) => val
        ? this.form.get(ctrl)!.enable()
        : this.form.get(ctrl)!.disable();
      toggle('reserve_cours_sigle');
      toggle('reserve_cours_session');
      toggle('reserve_cours_enseignant');
    });

    this.form.get('statut_bibliotheque')!.valueChanges.subscribe(() => this.appliquerValidationConditionnelle());
    this.appliquerValidationConditionnelle();

    this.route.queryParams.pipe(take(1)).subscribe(params => {
      this.triMode = params['tri'] === '1' && !!params['id'];
      if (params['id']) {
        this.editId = +params['id'];
        this.loadDemande(this.editId);
      }
      this.appliquerDroits();
    });
  }

  private loadDemande(id: number): void {
    this.reponsesService.getReponseById(id).subscribe({
      next: (row) => {
        if (this.triMode && row.tri_statut !== 'accepte' && row.tri_statut !== 'refuse') {
          // Pas une suggestion publique triée (pas encore triée, ou autre demande) — rien à compléter ici.
          this.router.navigate(['/usager/tri']);
          return;
        }
        if (row.tri_statut === 'accepte' || row.tri_statut === 'refuse') {
          this.avisTri = {
            statut: row.tri_statut, raison: row.tri_raison_refus ?? null,
            par: row.tri_par_nom || row.tri_par || null, date: row.tri_date ?? null,
          };
          const ctrl = this.form.get('tri_commentaire')!;
          ctrl.setValue(row.tri_commentaire ?? '');
          // Refus « Autre » : le commentaire reste obligatoire (même règle qu'à la décision de tri).
          if (this.commentaireTriObligatoire) {
            ctrl.setValidators([Validators.required, Validators.maxLength(2000), espacesSeulsInterdits]);
            ctrl.updateValueAndValidity();
          }
        }
        const d = row.reponses ?? {};
        if (this.triMode) {
          if (this.peutRefuserSuggestion) this.statusOptions = STATUTS_BIBLIOTHEQUE_SUGGESTION_REFUS;
          this.refusEnvoye = d.statut_bibliotheque === STATUT_SUGGESTION_REFUSEE;
          this.demandeurOrigine         = { nom: row.usager_nom ?? '', courriel: row.usager_courriel ?? '' };
          this.categorieDocumentOrigine = d.categorie_document ?? null;
          this.form.patchValue({ nom: this.demandeurOrigine.nom, courriel: this.demandeurOrigine.courriel });
        }
        if (d.reserve_cours) this.form.get('reserve_cours')!.setValue(d.reserve_cours);
        this.form.patchValue({
          usager_nom:                   d.usager_nom,
          statut:                       d.usager_statut,
          usager_faculte:               d.usager_faculte,
          bibliotheque:                 d.bibliotheque,
          // Suggestion publique pas encore complétée : priorité Urgent (le site Web envoie Régulier).
          priorite_demande:             this.triMode && d.statut_bibliotheque === STATUT_SUGGESTION_RECUE
                                          ? 'Urgent' : d.priorite_demande,
          bibliothecaire_disciplinaire: d.bibliothecaire_disciplinaire,
          titre_document:               d.titre_document,
          sous_titre:                   d.sous_titre,
          type_document:                typeDocumentDeSuggestion(d),
          edition:                      d.edition ?? '',
          auteur:                       d.auteur,
          editeur:                      d.editeur,
          date_publication:             d.date_publication,
          source_information:           d.source_information,
          isbn_issn:                    d.isbn_issn,
          note_usager:                  d.note_usager,
          courriel_tierce_personne:     d.courriel_tierce_personne ?? '',
          aviser_reservation:           d.aviser_reservation,
          // aviser_reception : pas repris depuis d — toujours true, voir le form group.
          date_requise_cours:           d.date_requise_cours,
          reserve_cours_sigle:          d.reserve_cours_sigle,
          reserve_cours_session:        d.reserve_cours_session,
          reserve_cours_enseignant:     d.reserve_cours_enseignant,
          statut_bibliotheque:          d.statut_bibliotheque,
          bibliotheque_note_interne:             d.bibliotheque_note_interne,
          techdoc_suggestion_transmise: d.techdoc_suggestion_transmise,
          techdoc_tri_notes:            d.techdoc_tri_notes,
        });
        // reserve_cours réactive ses sous-champs au chargement : on réapplique les droits.
        this.appliquerDroits();
      }
    });
  }

  private appliquerValidationConditionnelle(): void {
    const exige = this.exigeTousLesChamps;
    for (const nom of this.CHAMPS_REQUIS) {
      const ctrl = this.form.get(nom)!;
      const base = nom === 'bibliothecaire_disciplinaire' ? [Validators.email] : [];
      ctrl.setValidators(exige ? [Validators.required, ...base] : base);
      ctrl.updateValueAndValidity({ emitEvent: false });
    }
    this.form.updateValueAndValidity({ emitEvent: false });
  }

  /** Date de publication OU source d'information : l'une des deux suffit (comme le formulaire du
   *  site Web), exigée à la soumission aux ACQ. */
  private anneeOuSourceValidator(group: AbstractControl): ValidationErrors | null {
    if (group.get('statut_bibliotheque')?.value !== 'Soumettre aux ACQ') return null;
    const date   = group.get('date_publication')?.value;
    const source = group.get('source_information')?.value;
    return date || source ? null : { anneeOuSourceRequis: true };
  }


  stripDashes(event: Event): void {
    const input    = event.target as HTMLInputElement;
    const stripped = nettoyerIdentifiant(input.value);
    if (stripped !== input.value) {
      this.form.get('isbn_issn')?.setValue(stripped, { emitEvent: true });
    }
  }

  get f() { return this.form.controls; }

  /** Erreur affichée une fois le champ quitté (ou après une pause de frappe), ou à l'envoi. */
  voirErreur(champ: string): boolean {
    const c = this.form.get(champ);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  onReset(): void {
    this.submitted      = false;
    this.success        = false;
    this.error          = false;
    this.showSigleCours = false;
    this.form.reset({
      // form.reset() efface aussi les champs désactivés (nom/courriel) s'ils ne sont pas
      // explicitement fournis ici — on les réinjecte depuis l'authentification.
      nom:                  this.demandeurOrigine?.nom      ?? `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim(),
      courriel:             this.demandeurOrigine?.courriel ?? sessionStorage.getItem('courrielAdmin') ?? '',
      priorite_demande:    'Urgent',
      copieCourriel:       true,
      aviser_reservation:  false,
      aviser_reception:    true,
      reserve_cours:       false,
      statut_bibliotheque: 'Saisie en cours - En attente',
      techdoc_suggestion_transmise: false,
    });
  }

  onSubmit(): void {
    if (this.lectureSeule || !this.peutEnvoyer) return;
    this.submitted = true;
    if (this.form.invalid) return;

    this.isLoading = true;
    const v = this.form.getRawValue();

    this.derniereTitre    = v.titre_document;
    this.derniereCourriel = v.courriel;

    const payload = {
      demandeur:                    v.nom,
      usager_nom:                   v.usager_nom,
      usager_statut:                v.statut,
      usager_faculte:               v.usager_faculte,
      usager_courriel:              v.courriel,
      priorite_demande:             v.priorite_demande,
      bibliotheque:                 v.bibliotheque,
      bibliothecaire_disciplinaire: v.bibliothecaire_disciplinaire,
      // Format/Support : complété par les ACQ (section « ACQ : Suivi de la demande »).
      type_document:                v.type_document,
      edition:                      v.edition?.trim() || null,
      // Catégorie des ACQ : préremplie depuis le type de document, sinon celle d'origine.
      categorie_document:           categorieDepuisTypeDocument(v.type_document) ?? (this.triMode ? this.categorieDocumentOrigine : null),
      titre_document:               v.titre_document,
      sous_titre:                   v.sous_titre,
      auteur:                       v.auteur,
      editeur:                      v.editeur,
      date_publication:             v.date_publication,
      source_information:           v.source_information,
      isbn_issn:                    v.isbn_issn,
      format_support:               null,
      note_usager:                  v.note_usager,
      courriel_tierce_personne:     v.courriel_tierce_personne?.trim() || null,
      aviser_reservation:           v.aviser_reservation,
      aviser_reception:             v.aviser_reception,
      date_requise_cours:           v.date_requise_cours || null,
      reserve_cours:                v.reserve_cours,
      reserve_cours_sigle:          v.reserve_cours ? v.reserve_cours_sigle    : null,
      reserve_cours_session:        v.reserve_cours ? v.reserve_cours_session  : null,
      reserve_cours_enseignant:     v.reserve_cours ? v.reserve_cours_enseignant : null,
      bordereau_imprime:            'Non',
      acq_responsable_courriel:     null,
      techdoc_suggestion_transmise: v.techdoc_suggestion_transmise,
      techdoc_tri_notes:            v.techdoc_tri_notes,
      acq_raison_annulation:        null,
      acq_isbn:                     null,
      statut_bibliotheque:          v.statut_bibliotheque,
      bibliotheque_note_interne:             v.bibliotheque_note_interne,
      ...this.champCommentaireTri(v),
    };

    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload)
      : this.reponsesService.envoyerSuggestion(payload);

    obs.subscribe({
      next: (res: any) => {
        this.isLoading = false;
        const reponseId = this.editId ?? res?.id;
        if (reponseId) {
          this.uploaderPiecesJointes(reponseId, (echec) => this.naviguerApresSoumission(echec));
        } else {
          this.naviguerApresSoumission(false);
        }
      },
      error: () => { this.isLoading = false; this.error = true; }
    });
  }

  private naviguerApresSoumission(echecPieceJointe: boolean): void {
    const cle = echecPieceJointe      ? 'forms-usager.msg-soumise-pj-echec'
              : this.refusSelectionne ? 'form-suggestion.msg-refus-envoye'
              :                         'forms-usager.msg-soumise';
    this.naviguerVersListe(this.translate.instant(cle));
  }

  /** Commentaire de tri pour les ACQ : envoyé seulement pour une suggestion publique triée et
   *  par l'équipe de tri ; le backend le retire du JSON et met à jour tri_commentaire. */
  private champCommentaireTri(v: any): { tri_commentaire?: string | null } {
    return this.avisTri && this.peutSuiviTri ? { tri_commentaire: v.tri_commentaire?.trim() || null } : {};
  }

  onSave(): void {
    // « Suggestion refusée » ferme la suggestion : seulement par le bouton Envoyer.
    if (this.lectureSeule || this.refusSelectionne) return;
    this.submitted = true;
    if (this.form.invalid) return;
    this.isLoading = true;
    const v = this.form.getRawValue();
    const payload = {
      demandeur:                    v.nom,
      usager_nom:                   v.usager_nom,
      usager_statut:                v.statut,
      usager_faculte:               v.usager_faculte,
      usager_courriel:              v.courriel,
      priorite_demande:             v.priorite_demande,
      bibliotheque:                 v.bibliotheque,
      bibliothecaire_disciplinaire: v.bibliothecaire_disciplinaire,
      // Format/Support : complété par les ACQ (section « ACQ : Suivi de la demande »).
      type_document:                v.type_document,
      edition:                      v.edition?.trim() || null,
      // Catégorie des ACQ : préremplie depuis le type de document, sinon celle d'origine.
      categorie_document:           categorieDepuisTypeDocument(v.type_document) ?? (this.triMode ? this.categorieDocumentOrigine : null),
      titre_document:               v.titre_document,
      sous_titre:                   v.sous_titre,
      auteur:                       v.auteur,
      editeur:                      v.editeur,
      date_publication:             v.date_publication,
      source_information:           v.source_information,
      isbn_issn:                    v.isbn_issn,
      format_support:               null,
      note_usager:                  v.note_usager,
      courriel_tierce_personne:     v.courriel_tierce_personne?.trim() || null,
      aviser_reservation:           v.aviser_reservation,
      aviser_reception:             v.aviser_reception,
      date_requise_cours:           v.date_requise_cours || null,
      reserve_cours:                v.reserve_cours,
      reserve_cours_sigle:          v.reserve_cours ? v.reserve_cours_sigle      : null,
      reserve_cours_session:        v.reserve_cours ? v.reserve_cours_session    : null,
      reserve_cours_enseignant:     v.reserve_cours ? v.reserve_cours_enseignant : null,
      bordereau_imprime:            'Non',
      acq_responsable_courriel:     null,
      techdoc_suggestion_transmise: v.techdoc_suggestion_transmise,
      techdoc_tri_notes:            v.techdoc_tri_notes,
      acq_raison_annulation:        null,
      acq_isbn:                     null,
      statut_bibliotheque:          v.statut_bibliotheque || 'Saisie en cours - En attente',
      bibliotheque_note_interne:             v.bibliotheque_note_interne,
      ...this.champCommentaireTri(v),
    };
    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload)
      : this.reponsesService.envoyerSuggestion(payload);
    obs.subscribe({
      next: (res: any) => {
        this.isLoading = false;
        if (!this.editId && res?.id) this.editId = res.id;
        if (this.editId) {
          this.uploaderPiecesJointes(this.editId, (echec) => this.naviguerApresEnregistrement(echec));
        } else {
          this.naviguerApresEnregistrement(false);
        }
      },
      error: () => { this.isLoading = false; this.error = true; }
    });
  }

  private naviguerApresEnregistrement(echecPieceJointe: boolean): void {
    const message = echecPieceJointe
      ? this.translate.instant('forms-usager.msg-enregistree-pj-echec')
      : this.translate.instant('forms-usager.msg-enregistree');
    this.naviguerVersListe(message);
  }

  /** Retour à « Mes demandes », ou à l'historique de l'équipe pour une suggestion publique
   *  (elle n'apparaît pas dans « Mes demandes » : le demandeur est la personne d'origine). */
  private naviguerVersListe(message: string): void {
    if (this.triMode) {
      this.router.navigate(['/usager/tri'], { queryParams: { onglet: 'historique' }, state: { message } });
    } else {
      this.router.navigate(['/usager/profil'], { state: { message } });
    }
  }
}
