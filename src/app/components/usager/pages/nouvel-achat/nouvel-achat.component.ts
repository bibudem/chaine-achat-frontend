import { TranslateService } from '@ngx-translate/core';
import { Component, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs/operators';
import { ReponsesService } from '../../../../services/reponses.service';
import { BibliothequesService } from '../../../../services/bibliotheques.service';
import { ListeChoixOptions, STATUTS_BIBLIOTHEQUE, statutBibliothequeCanonique, FORMATS } from '../../../../lib/ListeChoixOptions';
import { courrielsUdem, courrielUdem } from '../../../../lib/ValidateurCourriels';
import { FondsRepartitionComponent } from '../../../shared/fonds-repartition/fonds-repartition.component';
import { PrixQuantiteComponent } from '../../../shared/prix-quantite/prix-quantite.component';
import { IDENTIFIANT_MAX, nettoyerIdentifiant } from '../../../../lib/IdentifiantDocument';
import { AuteurDemande, auteurSiAutre, messageServeur } from '../../../../lib/EditionCollaborative';

@Component({
  selector: 'app-nouvel-achat',
  templateUrl: './nouvel-achat.component.html',
  styleUrls: ['./nouvel-achat.component.css']
})
export class NouvelAchatComponent implements OnInit {
  /** Valeurs de format_support, pour le template. */
  readonly FORMATS = FORMATS;

  form!: FormGroup;
  submitted             = false;
  success               = false;

  error                 = false;
  isLoading             = false;
  showReserveCours      = false;
  showElectronique      = false;
  showMonographie       = false;
  showAviserReservation = true;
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

  /** Achat ponctuel : pas de périodiques (voir Nouvel abonnement). */
  categoriesDocument: string[] = [
    'Monographie', 'Base de données', 'Archives de monographies'
  ];

  /** Liste commune — voir ListeChoixOptions.sousTypesMonographie. */
  typesMonographie: string[] = new ListeChoixOptions().sousTypesMonographie;

  devises = new ListeChoixOptions().devisesOptions;
  /** Demande enregistrée avec des fonds en plusieurs devises (avant la rangée Prix). */
  devisesMultiples = false;

  priorites: string[] = ['Régulier', 'Prioritaire', 'Urgent'];

  statusOptions = STATUTS_BIBLIOTHEQUE;

  derniereTitre: string = '';
  derniereBibliotheque: string = '';
  dernierPrixCAD: number | null = null;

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
      error: (err) => { console.error('[NouvelAchat] uploaderPiecesJointes:', err); onDone(true); }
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
    const statut   = sessionStorage.getItem('groupeAdmin')  ?? '';

    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || []).map(b => b.nom);
    });

    this.form = this.fb.group({
      nom:                         [{ value: nom, disabled: true },      Validators.required],
      statut:                      [statut],
      courriel:                    [{ value: courriel, disabled: true }, [Validators.required, Validators.email]],
      bibliotheque:                ['',        Validators.required],
      priorite_demande:            ['Régulier', Validators.required],
      titre_document:              ['', [Validators.required, Validators.maxLength(500)]],
      sous_titre:                  ['', Validators.maxLength(500)],
      contenu_autochtone:          [false],
      auteur:                      ['', Validators.maxLength(300)],
      editeur:                     ['', [Validators.required, Validators.maxLength(300)]],
      isbn_issn:                   ['', [Validators.required, Validators.maxLength(IDENTIFIANT_MAX)]],
      date_publication:            ['', Validators.required],
      source_information:          ['', Validators.required],
      categorie_document:          ['', Validators.required],
      type_monographie:            [{ value: '', disabled: true }],
      format_support:              [FORMATS.imprime, Validators.required],
      format_pret_numerique:       ["Ne s'applique pas"],
      nombre_utilisateurs:         ['Accès illimité'],
      lien_plateforme:             [''],
      nombre_titres_inclus:        [null, Validators.min(1)],
      aviser_reservation:          ['', courrielUdem],
      localisation_emplacement:    ['', Validators.maxLength(255)],
      aviser_activation:           [{ value: '', disabled: true }, [courrielsUdem, Validators.maxLength(255)]],
      personne_a_aviser_courriel:  [{ value: '', disabled: true }, [courrielsUdem, Validators.maxLength(200)]],
      personne_aviser_disponible:  ['', [courrielsUdem, Validators.maxLength(200)]],
      // Rangée Prix (PrixQuantiteComponent) : total = quantité × prix unitaire, partagé entre les fonds.
      quantite:                    [1, [Validators.required, Validators.min(1)]],
      devise_originale:            [''],
      devise_autre_precision:      ['', Validators.maxLength(100)],
      prix_unitaire_devise:        [null, Validators.min(0.01)],
      prix_devise_originale:       [null],
      prix_cad:                    [null, Validators.min(0.01)],
      fonds_repartition:           this.fb.array([FondsRepartitionComponent.creerLigne()]),
      fonds_sn_projet:             ['',   Validators.maxLength(50)],
      mettreReserve:               [false],
      reserve_cours_sigle:         [{ value: '', disabled: true }],
      reserve_cours_session:       [{ value: '', disabled: true }],
      reserve_cours_enseignant:    [{ value: '', disabled: true }],
      note_commentaire:            ['', Validators.maxLength(1000)],
      statut_bibliotheque:         ['Saisie en cours - En attente'],
      bibliotheque_note_interne:            ['', Validators.maxLength(1000)],
    });

    this.form.get('categorie_document')!.valueChanges.subscribe(val => {
      this.showMonographie = val === 'Monographie';
      const typeMonographie = this.form.get('type_monographie')!;
      if (this.showMonographie) {
        typeMonographie.enable();
      } else {
        typeMonographie.disable();
      }
      this.majValidationTypeMonographie();
    });

    this.form.get('mettreReserve')!.valueChanges.subscribe(() => this.majValidationMettreReserve());

    this.form.get('format_support')!.valueChanges.subscribe(() => this.majValidationFormatSupport());

    this.form.get('statut_bibliotheque')!.valueChanges.subscribe(() => this.appliquerValidationConditionnelle());
    this.form.get('devise_originale')!.valueChanges.subscribe(() => this.majValidationDeviseAutre());

    this.fondsRepartitionArray.valueChanges.subscribe(() =>
      FondsRepartitionComponent.majValidationFondsSN(this.form, this.exigeTousLesChamps));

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

  private appliquerValidationConditionnelle(): void {
    const exige = this.exigeTousLesChamps;
    const simples: { nom: string; validators: any[] }[] = [
      { nom: 'titre_document',     validators: [Validators.maxLength(500)] },
      { nom: 'editeur',            validators: [Validators.maxLength(300)] },
      { nom: 'isbn_issn',          validators: [Validators.maxLength(IDENTIFIANT_MAX)] },
      { nom: 'date_publication',   validators: [] },
      { nom: 'source_information', validators: [] },
      { nom: 'categorie_document', validators: [] },
      { nom: 'format_support',     validators: [] },
      { nom: 'quantite',           validators: [Validators.min(1)] },
      { nom: 'devise_originale',     validators: [] },
      { nom: 'prix_unitaire_devise', validators: [Validators.min(0.01)] },
      { nom: 'prix_cad',             validators: [Validators.min(0.01)] },
    ];
    simples.forEach(({ nom, validators }) => {
      const ctrl = this.form.get(nom)!;
      ctrl.setValidators(exige ? [Validators.required, ...validators] : validators);
      ctrl.updateValueAndValidity({ emitEvent: false });
    });

    this.majValidationDeviseAutre();
    this.majValidationMettreReserve();
    this.majValidationFormatSupport();
    this.majValidationTypeMonographie();
    this.fondsRepartitionArray.controls.forEach(c => FondsRepartitionComponent.appliquerValidation(c as FormGroup, exige));
    FondsRepartitionComponent.majValidationFondsSN(this.form, exige);
  }

  /** Devise « Autre » : sa précision est obligatoire à la soumission aux ACQ. */
  private majValidationDeviseAutre(): void {
    const ctrl = this.form.get('devise_autre_precision')!;
    const requis = this.exigeTousLesChamps && this.form.get('devise_originale')!.value === 'Autre';
    ctrl.setValidators(requis ? [Validators.required, Validators.maxLength(100)] : [Validators.maxLength(100)]);
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  /** Type de monographie : obligatoire à la soumission aux ACQ, seulement si catégorie = Monographie. */
  private majValidationTypeMonographie(): void {
    const ctrl = this.form.get('type_monographie')!;
    ctrl.setValidators(this.showMonographie && this.exigeTousLesChamps ? [Validators.required] : []);
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  private majValidationMettreReserve(): void {
    const val        = this.form.get('mettreReserve')!.value;
    const exige       = this.exigeTousLesChamps;
    this.showReserveCours = val;
    const sigle      = this.form.get('reserve_cours_sigle')!;
    const session    = this.form.get('reserve_cours_session')!;
    const enseignant = this.form.get('reserve_cours_enseignant')!;
    if (val) {
      sigle.enable();
      sigle.setValidators(exige ? [Validators.required, Validators.pattern('^[A-Z]{3,4}[0-9]{4}$')] : [Validators.pattern('^[A-Z]{3,4}[0-9]{4}$')]);
      session.enable();
      session.setValidators(exige ? [Validators.required] : []);
      enseignant.enable();
      enseignant.setValidators(exige ? [Validators.required] : []);
    } else {
      sigle.disable();      sigle.clearValidators();
      session.disable();    session.clearValidators();
      enseignant.disable(); enseignant.clearValidators();
    }
    sigle.updateValueAndValidity({ emitEvent: false });
    session.updateValueAndValidity({ emitEvent: false });
    enseignant.updateValueAndValidity({ emitEvent: false });
  }

  private majValidationFormatSupport(): void {
    const val   = this.form.get('format_support')!.value;
    const exige = this.exigeTousLesChamps;
    this.showElectronique      = val === FORMATS.electronique;
    this.showAviserReservation = val === FORMATS.imprime;
    const lien      = this.form.get('lien_plateforme')!;
    const aviserRes = this.form.get('aviser_reservation')!;
    const aviserAct = this.form.get('aviser_activation')!;
    const personne  = this.form.get('personne_a_aviser_courriel')!;
    const disponible = this.form.get('personne_aviser_disponible')!;
    if (this.showElectronique) {
      lien.setValidators(exige ? [Validators.required, Validators.pattern('https?://.+')] : [Validators.pattern('https?://.+')]);
      aviserAct.enable();
      personne.enable();
      aviserRes.disable();
      disponible.disable();
    } else {
      lien.clearValidators();
      aviserAct.disable();
      personne.disable();
      aviserRes.enable();
      disponible.enable();
    }
    lien.updateValueAndValidity({ emitEvent: false });
    aviserRes.updateValueAndValidity({ emitEvent: false });
    aviserAct.updateValueAndValidity({ emitEvent: false });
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
        if (bd.format_support)     this.form.get('format_support')!.setValue(bd.format_support);
        // Ancienne demande avec une catégorie retirée de la liste (ex. Périodique) : conservée.
        if (bd.categorie_document && !this.categoriesDocument.includes(bd.categorie_document)) {
          this.categoriesDocument = [...this.categoriesDocument, bd.categorie_document];
        }
        if (bd.categorie_document) this.form.get('categorie_document')!.setValue(bd.categorie_document);
        if (sd.reserve_cours)      this.form.get('mettreReserve')!.setValue(sd.reserve_cours);
        this.form.patchValue({
          bibliotheque:           bd.bibliotheque,
          priorite_demande:       bd.priorite_demande,
          titre_document:         bd.titre_document,
          sous_titre:             bd.sous_titre,
          contenu_autochtone:     !!bd.contenu_autochtone,
          auteur:                 bd.auteur,
          editeur:                bd.editeur,
          isbn_issn:              bd.isbn_issn,
          date_publication:       bd.date_publication,
          source_information:     bd.source_information,
          format_pret_numerique:  bd.format_pret_numerique,
          nombre_utilisateurs:    bd.nombre_utilisateurs,
          lien_plateforme:        bd.lien_plateforme,
          nombre_titres_inclus:   bd.nombre_titres_inclus,
          aviser_reservation:     sd.usager_aviser_reservation,
          localisation_emplacement: bd.localisation_emplacement,
          aviser_activation:      sd.usager_aviser_activation,
          personne_a_aviser_courriel: bd.personne_a_aviser_courriel,
          personne_aviser_disponible: bd.personne_aviser_disponible,
          fonds_sn_projet:        bd.fonds_sn_projet,
          quantite:               sd.quantite,
          prix_unitaire_devise:   sd.prix_unitaire_devise ?? null,
          type_monographie:       sd.type_monographie,
          reserve_cours_sigle:    sd.reserve_cours_sigle,
          reserve_cours_session:  sd.reserve_cours_session,
          reserve_cours_enseignant: sd.reserve_cours_enseignant,
          note_commentaire:       bd.note_commentaire,
          statut_bibliotheque:    statutBibliothequeCanonique(bd.statut_bibliotheque),
          bibliotheque_note_interne:       bd.bibliotheque_note_interne,
        });
        this.chargerFondsRepartition(bd);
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

  get fondsSNRequis(): boolean   { return FondsRepartitionComponent.contientFondsSN(this.form); }
  get afficherFondsSN(): boolean { return FondsRepartitionComponent.afficherFondsSN(this.form); }

  get fondsRepartitionArray(): FormArray {
    return this.form.get('fonds_repartition') as FormArray;
  }

  /** Reconstruit le FormArray fonds_repartition à partir d'une réponse chargée (édition) —
   *  fonds_repartition (fonds partagés, ≥ 2 lignes, chacune avec sa propre devise/prix) si
   *  présent, sinon une seule ligne à partir des anciens champs top-level (rétrocompatibilité
   *  avec les réponses enregistrées avant l'ajout des fonds partagés). */
  private chargerFondsRepartition(bd: any): void {
    const arr = this.fondsRepartitionArray;
    while (arr.length) arr.removeAt(0);
    const lignesSource = Array.isArray(bd.fonds_repartition) && bd.fonds_repartition.length > 1
      ? bd.fonds_repartition
      : [{
          devise_originale:      bd.devise_originale,
          prix_devise_originale: bd.prix_devise_originale,
          prix_cad:              bd.prix_cad,
          fonds_budgetaire:      bd.fonds_budgetaire,
          pourcentage:           100,
        }];
    this.chargerRangeePrix(bd, lignesSource);
    lignesSource.forEach((l: any) => {
      // Rétrocompatibilité : une devise enregistrée qui ne correspond à aucun code connu
      // (ancienne saisie "Autre" avant l'ajout de la précision, ou valeur déjà en texte
      // libre) est restaurée comme "Autre" + la valeur d'origine dans le champ de précision.
      const deviseConnue = this.devises.some(d => d.code === l.devise_originale);
      arr.push(FondsRepartitionComponent.creerLigne({
        devise_originale:       deviseConnue || !l.devise_originale ? (l.devise_originale || '') : 'Autre',
        devise_autre_precision: deviseConnue || !l.devise_originale ? '' : l.devise_originale,
        prix_devise_originale:  l.prix_devise_originale ?? null,
        prix_cad:               l.prix_cad ?? null,
        fonds_budgetaire:       l.fonds_budgetaire || '',
        pourcentage:            l.pourcentage != null ? Number(l.pourcentage) : 100,
      }));
    });
    arr.controls.forEach(c => FondsRepartitionComponent.appliquerValidation(c as FormGroup, this.exigeTousLesChamps));
  }

  /** Rangée Prix d'une demande chargée : devise de la demande (ou de son premier fonds), prix
   *  total = somme des parts des fonds, prix total CAD enregistré ; prix unitaire proposé s'il
   *  manque (demande enregistrée avant ce champ). */
  private chargerRangeePrix(bd: any, lignes: any[]): void {
    this.devisesMultiples = FondsRepartitionComponent.devisesDifferentes(lignes);
    const devise = bd.devise_originale || lignes[0]?.devise_originale || '';
    const deviseConnue = this.devises.some(d => d.code === devise);
    const total = lignes.length > 1
      ? Math.round(lignes.reduce((s, l) => s + (Number(l.prix_devise_originale) || 0), 0) * 100) / 100
      : (bd.prix_devise_originale ?? null);
    this.form.patchValue({
      devise_originale:       deviseConnue || !devise ? devise : 'Autre',
      devise_autre_precision: deviseConnue || !devise ? '' : devise,
      prix_devise_originale:  total || null,
      prix_cad:               bd.prix_cad ?? null,
    }, { emitEvent: false });
    PrixQuantiteComponent.completerPrixUnitaire(this.form);
    this.majValidationDeviseAutre();
  }

  isInvalid(field: string): boolean {
    const c = this.form.get(field);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  onReset(): void {
    this.submitted             = false;
    this.success               = false;
    this.error                 = false;
    this.showReserveCours      = false;
    this.showElectronique      = false;
    this.showMonographie       = false;
    this.showAviserReservation = true;
    this.form.reset({
      // form.reset() efface aussi les champs désactivés (nom/courriel) s'ils ne sont pas
      // explicitement fournis ici — on les réinjecte depuis l'authentification.
      nom:                    `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim(),
      courriel:               sessionStorage.getItem('courrielAdmin') ?? '',
      priorite_demande:      'Régulier',
      format_support:        FORMATS.imprime,
      format_pret_numerique: "Ne s'applique pas",
      nombre_utilisateurs:   'Accès illimité',
      mettreReserve:         false,
      quantite:              1,
      statut_bibliotheque:   'Saisie en cours - En attente',
    });
    this.devisesMultiples = false;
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
    this.dernierPrixCAD       = Number(v.prix_cad) > 0 ? Number(v.prix_cad) : null;

    const payload = {
      baseData: {
        formulaire_type:       'Nouvel achat unique',
        demandeur:             v.nom,
        bibliotheque:          v.bibliotheque,
        priorite_demande:      v.priorite_demande,
        titre_document:        v.titre_document,
        sous_titre:            v.sous_titre,
        contenu_autochtone:    !!v.contenu_autochtone,
        auteur:                v.auteur,
        editeur:               v.editeur,
        isbn_issn:             v.isbn_issn,
        date_publication:      v.date_publication,
        source_information:    v.source_information,
        categorie_document:    v.categorie_document,
        format_support:        v.format_support,
        localisation_emplacement: this.showAviserReservation ? v.localisation_emplacement : null,
        format_pret_numerique: v.format_pret_numerique,
        nombre_utilisateurs:   this.showElectronique ? v.nombre_utilisateurs : null,
        lien_plateforme:       this.showElectronique ? v.lien_plateforme : null,
        nombre_titres_inclus:  this.showElectronique ? v.nombre_titres_inclus : null,
        personne_a_aviser_courriel: this.showElectronique ? v.personne_a_aviser_courriel : null,
        personne_aviser_disponible: this.showAviserReservation ? (v.personne_aviser_disponible || null) : null,
        // Totaux de la rangée Prix (quantité × prix unitaire), partagés entre les fonds
        prix_cad:              this.dernierPrixCAD,
        devise_originale:      this.resoudreDevise(v),
        prix_devise_originale: Number(v.prix_devise_originale) > 0 ? Number(v.prix_devise_originale) : null,
        fonds_budgetaire:      repartition[0]?.fonds_budgetaire || '',
        fonds_repartition:     repartition,
        fonds_sn_projet:       v.fonds_sn_projet,
        note_commentaire:      v.note_commentaire,
        statut_bibliotheque:   v.statut_bibliotheque,
        bibliotheque_note_interne:      v.bibliotheque_note_interne,
        statut_acq:            'En attente',
        send_notification:     v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        type_monographie:          this.showMonographie ? v.type_monographie : null,
        format_electronique:       this.showElectronique ? v.format_pret_numerique : null,
        quantite:                  v.quantite,
        prix_unitaire_devise:      v.prix_unitaire_devise || null,
        usager_aviser_reservation: this.showAviserReservation ? v.aviser_reservation : null,
        usager_aviser_activation:  this.showElectronique ? v.aviser_activation : null,
        reserve_cours:             v.mettreReserve,
        reserve_cours_sigle:       v.mettreReserve ? v.reserve_cours_sigle     : null,
        reserve_cours_session:     v.mettreReserve ? v.reserve_cours_session    : null,
        reserve_cours_enseignant:  v.mettreReserve ? v.reserve_cours_enseignant : null,
      },
    };

    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerNouvelAchat(payload);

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
    const payload = {
      baseData: {
        formulaire_type:       'Nouvel achat unique',
        demandeur:             v.nom,
        bibliotheque:          v.bibliotheque,
        priorite_demande:      v.priorite_demande,
        titre_document:        v.titre_document,
        sous_titre:            v.sous_titre,
        contenu_autochtone:    !!v.contenu_autochtone,
        auteur:                v.auteur,
        editeur:               v.editeur,
        isbn_issn:             v.isbn_issn,
        date_publication:      v.date_publication,
        source_information:    v.source_information,
        categorie_document:    v.categorie_document,
        format_support:        v.format_support,
        localisation_emplacement: this.showAviserReservation ? v.localisation_emplacement : null,
        format_pret_numerique: v.format_pret_numerique,
        nombre_utilisateurs:   this.showElectronique ? v.nombre_utilisateurs : null,
        lien_plateforme:       this.showElectronique ? v.lien_plateforme : null,
        nombre_titres_inclus:  this.showElectronique ? v.nombre_titres_inclus : null,
        personne_a_aviser_courriel: this.showElectronique ? v.personne_a_aviser_courriel : null,
        personne_aviser_disponible: this.showAviserReservation ? (v.personne_aviser_disponible || null) : null,
        // Totaux de la rangée Prix (quantité × prix unitaire), partagés entre les fonds
        prix_cad:              Number(v.prix_cad) > 0 ? Number(v.prix_cad) : null,
        devise_originale:      this.resoudreDevise(v),
        prix_devise_originale: Number(v.prix_devise_originale) > 0 ? Number(v.prix_devise_originale) : null,
        fonds_budgetaire:      repartition[0]?.fonds_budgetaire || '',
        fonds_repartition:     repartition,
        fonds_sn_projet:       v.fonds_sn_projet,
        note_commentaire:      v.note_commentaire,
        statut_bibliotheque:   v.statut_bibliotheque || 'Saisie en cours - En attente',
        bibliotheque_note_interne:      v.bibliotheque_note_interne,
        statut_acq:            'En attente',
        send_notification:     v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        type_monographie:          this.showMonographie ? v.type_monographie : null,
        format_electronique:       this.showElectronique ? v.format_pret_numerique : null,
        quantite:                  v.quantite,
        prix_unitaire_devise:      v.prix_unitaire_devise || null,
        usager_aviser_reservation: this.showAviserReservation ? v.aviser_reservation : null,
        usager_aviser_activation:  this.showElectronique ? v.aviser_activation : null,
        reserve_cours:             v.mettreReserve,
        reserve_cours_sigle:       v.mettreReserve ? v.reserve_cours_sigle     : null,
        reserve_cours_session:     v.mettreReserve ? v.reserve_cours_session    : null,
        reserve_cours_enseignant:  v.mettreReserve ? v.reserve_cours_enseignant : null,
      },
    };
    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerNouvelAchat(payload);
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
