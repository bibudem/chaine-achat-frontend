import { TranslateService } from '@ngx-translate/core';
import { Component, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs/operators';
import { ReponsesService } from '../../../../services/reponses.service';
import { BibliothequesService } from '../../../../services/bibliotheques.service';
import { ListeChoixOptions, STATUTS_BIBLIOTHEQUE, statutBibliothequeCanonique, creationNoticeParDefaut, FORMATS, financesRequisesPourPrecision } from '../../../../lib/ListeChoixOptions';
import { courrielsUdem, courrielUdem } from '../../../../lib/ValidateurCourriels';
import { FondsRepartitionComponent } from '../../../shared/fonds-repartition/fonds-repartition.component';
import { IDENTIFIANT_MAX, nettoyerIdentifiant } from '../../../../lib/IdentifiantDocument';
import { AuteurDemande, auteurSiAutre, messageServeur } from '../../../../lib/EditionCollaborative';

@Component({
  selector: 'app-modification-ccol',
  templateUrl: './modification-ccol.component.html',
  styleUrls: ['./modification-ccol.component.css']
})
export class ModificationCcolComponent implements OnInit {
  /** Valeurs de format_support, pour le template. */
  readonly FORMATS = FORMATS;

  form!: FormGroup;
  submitted        = false;
  success          = false;
  error            = false;
  isLoading        = false;
  showElectronique = false;
  showImprime      = true;
  editId:  number | null = null;
  /** Date de dernière modification de la demande chargée : le serveur refuse l'enregistrement
   *  si quelqu'un l'a modifiée entre-temps. */
  private version: string | null | undefined = undefined;
  /** Auteur de la demande quand ce n'est pas la personne connectée (demande d'un collègue). */
  auteurAutre: AuteurDemande | null = null;
  /** Message précis du serveur (droits, modification simultanée) ; sinon message générique. */
  messageErreur = '';

  /** Chargée dynamiquement — voir Configuration > Bibliothèques. */
  bibliotheques: string[] = [];

  categoriesDocument: string[] = [
    'Monographie', 'Périodique', 'Base de données',
    'Archives de périodiques', 'Archives de monographies'
  ];

  precisionsDemande: string[] = [
    'Achat de complément de collection (CCOL) pour abonnement (courant ou ancien)',
    'Achat de numéro de périodique hors abonnement',
    "Achat d'archives de périodiques (web)",
    "Achat en vue d'un NABO",
    "Annulation d'abonnement",
    'Cesse de paraître',
    'Changement de support',
    'Changement de titre',
    'Création de notice pour abonnement courant',
    "Modification du nombre d'utilisateurs"
  ];

  priorites: string[] = ['Régulier', 'Prioritaire', 'Urgent'];
  devises = new ListeChoixOptions().devisesOptions;

  statusOptions = STATUTS_BIBLIOTHEQUE;

  derniereTitre        = '';
  derniereBibliotheque = '';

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
      error: (err) => { console.error('[ModificationCcol] uploaderPiecesJointes:', err); onDone(true); }
    });
  }

  constructor(
    private fb: FormBuilder,
    private reponsesService: ReponsesService,
    private route: ActivatedRoute,
    private router: Router,
    private bibliothequesService: BibliothequesService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    const nom      = `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim();
    const courriel = sessionStorage.getItem('courrielAdmin') ?? '';
    const statut   = sessionStorage.getItem('groupeAdmin')   ?? '';

    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || []).map(b => b.nom);
    });

    this.form = this.fb.group({
      nom:                  [{ value: nom, disabled: true },      Validators.required],
      statut:               [statut],
      courriel:             [{ value: courriel, disabled: true }, [Validators.required, Validators.email]],
      bibliotheque:         ['',       Validators.required],
      fonds_repartition:    this.fb.array([FondsRepartitionComponent.creerLigne()]),
      priorite_demande:     ['Régulier', Validators.required],
      titre_document:       ['', [Validators.required, Validators.maxLength(500)]],
      sous_titre:           ['', Validators.maxLength(500)],
      contenu_autochtone:   [false],
      editeur:              ['', [Validators.required, Validators.maxLength(300)]],
      isbn_issn:            ['', [Validators.required, Validators.maxLength(IDENTIFIANT_MAX)]],
      date_publication:     [''],
      categorie_document:   ['', Validators.required],
      precision_demande:     ['', Validators.required],
      numero_oclc:           [''],
      periode_couverte:      [''],
      catalogue:             ['', Validators.maxLength(200)],
      format_support:           [FORMATS.imprime, Validators.required],
      localisation_emplacement: [''],
      creation_notice_dtdm:     [true],
      lien_plateforme:          [''],
      nombre_utilisateurs:      ['Accès illimité'],
      nombre_titres_inclus:     [null, Validators.min(1)],
      usager_aviser_activation: [{ value: '', disabled: true }, [courrielsUdem, Validators.maxLength(255)]],
      personne_a_aviser_courriel: [{ value: '', disabled: true }, [courrielsUdem, Validators.maxLength(200)]],
      personne_aviser_disponible: ['', [courrielsUdem, Validators.maxLength(200)]],
      usager_aviser_reservation:  ['', courrielUdem],
      fonds_sn_projet:    ['', Validators.maxLength(50)],
      source_information: ['', Validators.required],
      note_commentaire: ['', Validators.maxLength(1000)],
      statut_bibliotheque: ['Saisie en cours - En attente'],
      bibliotheque_note_interne:    ['', Validators.maxLength(1000)],
    });

    this.form.get('format_support')!.valueChanges.subscribe(() => this.majValidationFormatSupport());

    this.form.get('statut_bibliotheque')!.valueChanges.subscribe(() => this.appliquerValidationConditionnelle());
    // Type de demande : Informations financières obligatoires seulement pour un achat.
    this.form.get('precision_demande')!.valueChanges.subscribe(() => this.appliquerValidationConditionnelle());

    this.fondsRepartitionArray.valueChanges.subscribe(() =>
      FondsRepartitionComponent.majValidationFondsSN(this.form, this.exigeFinances));

    this.appliquerValidationConditionnelle();

    this.route.queryParams.pipe(take(1)).subscribe(params => {
      if (params['id']) {
        this.editId = +params['id'];
        this.loadDemande(this.editId);
      }
    });
  }

  get exigeTousLesChamps(): boolean {
    return this.form.get('statut_bibliotheque')?.value === 'Soumettre aux ACQ';
  }

  /** Type de demande autre qu'un achat : aucun montant à prévoir, section facultative. */
  get financesFacultatives(): boolean {
    return !financesRequisesPourPrecision(this.form.get('precision_demande')?.value);
  }

  /** Informations financières exigées : à la soumission aux ACQ, et seulement pour un achat. */
  get exigeFinances(): boolean {
    return this.exigeTousLesChamps && !this.financesFacultatives;
  }

  private appliquerValidationConditionnelle(): void {
    const exige = this.exigeTousLesChamps;
    const simples: { nom: string; validators: any[] }[] = [
      { nom: 'titre_document',     validators: [Validators.maxLength(500)] },
      { nom: 'editeur',            validators: [Validators.maxLength(300)] },
      { nom: 'isbn_issn',          validators: [Validators.maxLength(IDENTIFIANT_MAX)] },
      { nom: 'categorie_document', validators: [] },
      { nom: 'precision_demande',  validators: [] },
      { nom: 'format_support',     validators: [] },
      { nom: 'source_information', validators: [] },
    ];
    simples.forEach(({ nom, validators }) => {
      const ctrl = this.form.get(nom)!;
      ctrl.setValidators(exige ? [Validators.required, ...validators] : validators);
      ctrl.updateValueAndValidity({ emitEvent: false });
    });

    this.majValidationFormatSupport();
    this.fondsRepartitionArray.controls.forEach(c => FondsRepartitionComponent.appliquerValidation(c as FormGroup, this.exigeFinances));
    FondsRepartitionComponent.majValidationFondsSN(this.form, this.exigeFinances);
  }

  private majValidationFormatSupport(): void {
    const val   = this.form.get('format_support')!.value;
    const exige = this.exigeTousLesChamps;
    this.showElectronique = val === FORMATS.electronique || val === FORMATS.mixte;
    this.showImprime      = val === FORMATS.imprime || val === FORMATS.mixte;
    const lien   = this.form.get('lien_plateforme')!;
    const aviser = this.form.get('usager_aviser_activation')!;
    const personne = this.form.get('personne_a_aviser_courriel')!;
    this.form.get('creation_notice_dtdm')!.setValue(creationNoticeParDefaut(val), { emitEvent: false });
    if (this.showElectronique) {
      lien.setValidators(exige ? [Validators.required, Validators.pattern('https?://.+')] : [Validators.pattern('https?://.+')]);
      aviser.enable();
      personne.enable();
    } else {
      lien.clearValidators();
      aviser.disable();
      personne.disable();
    }
    // Personne à aviser lorsque le document est disponible et usager à aviser (réservation) :
    // imprimé seulement (y compris Imprimé et électronique), comme pour Nouvel abonnement.
    for (const nom of ['personne_aviser_disponible', 'usager_aviser_reservation']) {
      const ctrl = this.form.get(nom)!;
      if (this.showImprime) ctrl.enable();
      else { ctrl.disable(); ctrl.setValue('', { emitEvent: false }); }
    }
    lien.updateValueAndValidity({ emitEvent: false });
    aviser.updateValueAndValidity({ emitEvent: false });
    personne.updateValueAndValidity({ emitEvent: false });
  }

  private loadDemande(id: number): void {
    this.reponsesService.getReponseById(id).subscribe({
      next: (row) => {
        this.version     = row.date_modification ?? null;
        this.auteurAutre = auteurSiAutre(row);
        if (this.auteurAutre) {
          this.form.patchValue({ nom: this.auteurAutre.nom, courriel: this.auteurAutre.courriel });
        }
        const bd = row.reponses?.baseData ?? {};
        const sd = row.reponses?.specificData ?? {};
        if (bd.format_support) this.form.get('format_support')!.setValue(bd.format_support);
        this.chargerFondsRepartition(bd);
        this.form.patchValue({
          bibliotheque:             bd.bibliotheque,
          priorite_demande:         bd.priorite_demande,
          titre_document:           bd.titre_document,
          sous_titre:               bd.sous_titre,
          contenu_autochtone:       !!bd.contenu_autochtone,
          editeur:                  bd.editeur,
          isbn_issn:                bd.isbn_issn,
          date_publication:         bd.date_publication,
          categorie_document:       bd.categorie_document,
          precision_demande:        sd.precision_demande,
          numero_oclc:              sd.numero_oclc,
          // « Date de début d'abonnement » retirée (redondante) : une ancienne valeur passe dans Période / volumaison.
          periode_couverte:         bd.periode_couverte || sd.date_debut_abonnement || '',
          catalogue:                bd.catalogue,
          localisation_emplacement: bd.localisation_emplacement,
          creation_notice_dtdm:     bd.creation_notice_dtdm,
          lien_plateforme:          bd.lien_plateforme,
          nombre_utilisateurs:      bd.nombre_utilisateurs,
          nombre_titres_inclus:     bd.nombre_titres_inclus,
          usager_aviser_activation: sd.usager_aviser_activation,
          usager_aviser_reservation: sd.usager_aviser_reservation,
          personne_a_aviser_courriel: bd.personne_a_aviser_courriel,
          personne_aviser_disponible: bd.personne_aviser_disponible,
          fonds_sn_projet:          bd.fonds_sn_projet,
          source_information:       bd.source_information,
          note_commentaire:         bd.note_commentaire,
          statut_bibliotheque:      statutBibliothequeCanonique(bd.statut_bibliotheque),
          bibliotheque_note_interne:         bd.bibliotheque_note_interne,
        });
      }
    });
  }


  stripDashes(event: Event): void {
    const input    = event.target as HTMLInputElement;
    const stripped = nettoyerIdentifiant(input.value);
    if (stripped !== input.value) {
      this.form.get('isbn_issn')?.setValue(stripped, { emitEvent: true });
    }
  }

  get f() { return this.form.controls; }

  get fondsSNRequis(): boolean   { return FondsRepartitionComponent.contientFondsSN(this.form); }
  get afficherFondsSN(): boolean { return FondsRepartitionComponent.afficherFondsSN(this.form); }

  get fondsRepartitionArray(): FormArray {
    return this.form.get('fonds_repartition') as FormArray;
  }

  /** "Autre" + précision libre → la valeur envoyée/stockée en base est directement le texte
   *  saisi (ex. "Réal brésilien"), sans colonne dédiée — voir devise_autre_precision. */
  private resoudreDevise(l: any): string {
    return l.devise_originale === 'Autre' ? (l.devise_autre_precision || 'Autre') : l.devise_originale;
  }

  /** Répartition prête pour l'envoi : devise résolue (voir resoudreDevise), sans le champ
   *  devise_autre_precision (usage FE uniquement, non stocké côté serveur). */
  private repartitionAEnvoyer(v: any): any[] {
    return v.fonds_repartition.map((l: any) => ({
      devise_originale:      this.resoudreDevise(l),
      prix_devise_originale: l.prix_devise_originale,
      prix_cad:              l.prix_cad,
      fonds_budgetaire:      l.fonds_budgetaire,
      pourcentage:           l.pourcentage,
    }));
  }

  /** Reconstruit le FormArray fonds_repartition à partir d'une réponse chargée (édition) —
   *  fonds_repartition (fonds partagés, ≥ 2 lignes, chacune avec sa propre devise/prix) si
   *  présent, sinon une seule ligne à partir des anciens champs top-level (rétrocompatibilité
   *  avec les réponses enregistrées avant l'ajout des fonds partagés). */
  private chargerFondsRepartition(bd: any): void {
    const array = this.fondsRepartitionArray;
    while (array.length) array.removeAt(0);
    const lignesSource = Array.isArray(bd.fonds_repartition) && bd.fonds_repartition.length > 1
      ? bd.fonds_repartition
      : [{
          devise_originale:      bd.devise_originale,
          prix_devise_originale: bd.prix_devise_originale,
          prix_cad:              bd.prix_cad,
          fonds_budgetaire:      bd.fonds_budgetaire,
          pourcentage:           100,
        }];
    lignesSource.forEach((l: any) => {
      const deviseConnue = this.devises.some(d => d.code === l.devise_originale);
      array.push(FondsRepartitionComponent.creerLigne({
        devise_originale:       deviseConnue || !l.devise_originale ? (l.devise_originale || '') : 'Autre',
        devise_autre_precision: deviseConnue || !l.devise_originale ? '' : l.devise_originale,
        prix_devise_originale:  l.prix_devise_originale ?? null,
        prix_cad:               l.prix_cad ?? null,
        fonds_budgetaire:       l.fonds_budgetaire || '',
        pourcentage:            l.pourcentage != null ? Number(l.pourcentage) : 100,
      }));
    });
    array.controls.forEach(c => FondsRepartitionComponent.appliquerValidation(c as FormGroup, this.exigeFinances));
  }

  isInvalid(field: string): boolean {
    const c = this.form.get(field);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  onReset(): void {
    this.submitted        = false;
    this.success          = false;
    this.error            = false;
    this.showElectronique = false;
    this.showImprime      = true;
    this.form.reset({
      // form.reset() efface aussi les champs désactivés (nom/courriel) s'ils ne sont pas
      // explicitement fournis ici — on les réinjecte depuis l'authentification.
      nom:                   `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim(),
      courriel:              sessionStorage.getItem('courrielAdmin') ?? '',
      priorite_demande:     'Régulier',
      format_support:       FORMATS.imprime,
      nombre_utilisateurs:  'Accès illimité',
      creation_notice_dtdm: true,
      statut_bibliotheque:  'Saisie en cours - En attente',
    });
    this.chargerFondsRepartition({});
  }

  onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) return;

    this.isLoading = true;
    const v = this.form.getRawValue();
    const repartition = this.repartitionAEnvoyer(v);

    this.derniereTitre        = v.titre_document;
    this.derniereBibliotheque = v.bibliotheque;
    const totalPrixCad        = repartition.reduce((s, l) => s + (Number(l.prix_cad) || 0), 0);

    const payload = {
      baseData: {
        formulaire_type:          'Modification et CCOL',
        demandeur:                v.nom,
        bibliotheque:             v.bibliotheque,
        fonds_budgetaire:         repartition[0]?.fonds_budgetaire || '',
        fonds_repartition:        repartition,
        priorite_demande:         v.priorite_demande,
        titre_document:           v.titre_document,
        sous_titre:               v.sous_titre,
        contenu_autochtone:       !!v.contenu_autochtone,
        editeur:                  v.editeur,
        isbn_issn:                v.isbn_issn,
        date_publication:         v.date_publication,
        categorie_document:       v.categorie_document,
        format_support:           v.format_support,
        localisation_emplacement: this.showImprime     ? v.localisation_emplacement : null,
        creation_notice_dtdm:     v.creation_notice_dtdm,
        lien_plateforme:          this.showElectronique ? v.lien_plateforme          : null,
        nombre_utilisateurs:      this.showElectronique ? v.nombre_utilisateurs      : null,
        nombre_titres_inclus:     this.showElectronique ? v.nombre_titres_inclus     : null,
        personne_a_aviser_courriel: this.showElectronique ? v.personne_a_aviser_courriel : null,
        personne_aviser_disponible: this.showImprime ? (v.personne_aviser_disponible || null) : null,
        catalogue:                v.catalogue,
        // 0 ne peut provenir que de lignes vides (Validators.min(0.01) interdit un vrai 0) —
        // conserver null plutôt que 0 pour ne pas rebloquer la ligne au rechargement en brouillon.
        prix_cad:                 totalPrixCad > 0 ? totalPrixCad : null,
        devise_originale:         repartition[0]?.devise_originale || '',
        prix_devise_originale:    repartition[0]?.prix_devise_originale ?? null,
        periode_couverte:         v.periode_couverte,
        fonds_sn_projet:          v.fonds_sn_projet,
        source_information:       v.source_information,
        note_commentaire:         v.note_commentaire,
        statut_bibliotheque:      v.statut_bibliotheque,
        bibliotheque_note_interne:         v.bibliotheque_note_interne,
        statut_acq:               'En attente',
        send_notification:        v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        precision_demande:        v.precision_demande,
        numero_oclc:              v.numero_oclc,
        usager_aviser_activation: this.showElectronique ? v.usager_aviser_activation : null,
        usager_aviser_reservation: this.showImprime ? (v.usager_aviser_reservation || null) : null,
      },
    };

    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerModificationCcol(payload);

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
      error: (err) => { this.isLoading = false; this.error = true; this.messageErreur = messageServeur(err); }
    });
  }

  private naviguerApresSoumission(echecPieceJointe: boolean): void {
    const message = echecPieceJointe
      ? this.translate.instant('forms-usager.msg-soumise-pj-echec')
      : this.translate.instant('forms-usager.msg-soumise');
    this.router.navigate(['/usager/profil'], { state: { message, toutes: !!this.auteurAutre } });
  }

  onSave(): void {
    this.submitted = true;
    if (this.form.invalid) return;
    this.isLoading = true;
    const v = this.form.getRawValue();
    const repartition = this.repartitionAEnvoyer(v);
    const totalPrixCad = repartition.reduce((s, l) => s + (Number(l.prix_cad) || 0), 0);
    const payload = {
      baseData: {
        formulaire_type:          'Modification et CCOL',
        demandeur:                v.nom,
        bibliotheque:             v.bibliotheque,
        fonds_budgetaire:         repartition[0]?.fonds_budgetaire || '',
        fonds_repartition:        repartition,
        priorite_demande:         v.priorite_demande,
        titre_document:           v.titre_document,
        sous_titre:               v.sous_titre,
        contenu_autochtone:       !!v.contenu_autochtone,
        editeur:                  v.editeur,
        isbn_issn:                v.isbn_issn,
        date_publication:         v.date_publication,
        categorie_document:       v.categorie_document,
        format_support:           v.format_support,
        localisation_emplacement: this.showImprime     ? v.localisation_emplacement : null,
        creation_notice_dtdm:     v.creation_notice_dtdm,
        lien_plateforme:          this.showElectronique ? v.lien_plateforme          : null,
        nombre_utilisateurs:      this.showElectronique ? v.nombre_utilisateurs      : null,
        nombre_titres_inclus:     this.showElectronique ? v.nombre_titres_inclus     : null,
        personne_a_aviser_courriel: this.showElectronique ? v.personne_a_aviser_courriel : null,
        personne_aviser_disponible: this.showImprime ? (v.personne_aviser_disponible || null) : null,
        catalogue:                v.catalogue,
        // 0 ne peut provenir que de lignes vides (Validators.min(0.01) interdit un vrai 0) —
        // conserver null plutôt que 0 pour ne pas rebloquer la ligne au rechargement en brouillon.
        prix_cad:                 totalPrixCad > 0 ? totalPrixCad : null,
        devise_originale:         repartition[0]?.devise_originale || '',
        prix_devise_originale:    repartition[0]?.prix_devise_originale ?? null,
        periode_couverte:         v.periode_couverte,
        fonds_sn_projet:          v.fonds_sn_projet,
        source_information:       v.source_information,
        note_commentaire:         v.note_commentaire,
        statut_bibliotheque:      v.statut_bibliotheque || 'Saisie en cours - En attente',
        bibliotheque_note_interne:         v.bibliotheque_note_interne,
        statut_acq:               'En attente',
        send_notification:        v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        precision_demande:        v.precision_demande,
        numero_oclc:              v.numero_oclc,
        usager_aviser_activation: this.showElectronique ? v.usager_aviser_activation : null,
        usager_aviser_reservation: this.showImprime ? (v.usager_aviser_reservation || null) : null,
      },
    };
    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerModificationCcol(payload);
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
      error: (err) => { this.isLoading = false; this.error = true; this.messageErreur = messageServeur(err); }
    });
  }

  private naviguerApresEnregistrement(echecPieceJointe: boolean): void {
    const message = echecPieceJointe
      ? this.translate.instant('forms-usager.msg-enregistree-pj-echec')
      : this.translate.instant('forms-usager.msg-enregistree');
    this.router.navigate(['/usager/profil'], { state: { message, toutes: !!this.auteurAutre } });
  }
}
