import { TranslateService } from '@ngx-translate/core';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs/operators';
import { ReponsesService } from '../../../../services/reponses.service';
import { ConfigService, TauxRates } from '../../../../services/config.service';
import { BibliothequesService } from '../../../../services/bibliotheques.service';
import { ListeChoixOptions, STATUTS_BIBLIOTHEQUE, statutBibliothequeCanonique, creationNoticeParDefaut, FORMATS, PLATEFORMES_PEB, LISTE_PLATEFORMES_PEB, BIBLIOTHEQUE_PEB } from '../../../../lib/ListeChoixOptions';
import { convertirPrixCad, estDeviseConvertible } from '../../../../lib/ConversionDevise';
import { IDENTIFIANT_MAX, nettoyerIdentifiant } from '../../../../lib/IdentifiantDocument';
import { AuteurDemande, auteurSiAutre, messageServeur } from '../../../../lib/EditionCollaborative';

@Component({
  selector: 'app-peb-tipasa-numerique',
  templateUrl: './peb-tipasa-numerique.component.html',
  styleUrls: ['./peb-tipasa-numerique.component.css']
})
export class PebTipasaNumeriqueComponent implements OnInit {
  /** Valeurs de format_support, pour le template. */
  readonly FORMATS = FORMATS;

  form!: FormGroup;
  submitted        = false;
  success          = false;
  error            = false;
  isLoading        = false;
  showImprime      = false;
  editId:  number | null = null;
  /** Date de dernière modification de la demande chargée : le serveur refuse l'enregistrement
   *  si quelqu'un l'a modifiée entre-temps. */
  private version: string | null | undefined = undefined;
  /** Auteur de la demande quand ce n'est pas la personne connectée (demande d'un collègue). */
  auteurAutre: AuteurDemande | null = null;
  /** Message précis du serveur (droits, modification simultanée) ; sinon message générique. */
  messageErreur = '';
  /** Taux de change vers CAD par devise — voir ConfigService.getTauxRates(). */
  tauxRates: TauxRates = { CAD: 1, USD: 1.368 };

  /** Chargée dynamiquement — voir Configuration > Bibliothèques. */
  bibliotheques: string[] = [];

  /** Liste commune — voir ListeChoixOptions.sousTypesMonographie. */
  typesMonographie: string[] = new ListeChoixOptions().sousTypesMonographie;

  priorites: string[] = ['Régulier', 'Prioritaire', 'Urgent'];
  devises = new ListeChoixOptions().devisesOptions;
  readonly PLATEFORMES = PLATEFORMES_PEB;
  readonly plateformes = LISTE_PLATEFORMES_PEB;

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
      error: (err) => { console.error('[PebTipasaNumerique] uploaderPiecesJointes:', err); onDone(true); }
    });
  }

  constructor(
    private fb: FormBuilder,
    private reponsesService: ReponsesService,
    private route: ActivatedRoute,
    private router: Router,
    private configService: ConfigService,
    private bibliothequesService: BibliothequesService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    const nom      = `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim();
    const courriel = sessionStorage.getItem('courrielAdmin') ?? '';
    const statut   = sessionStorage.getItem('groupeAdmin')   ?? '';

    this.form = this.fb.group({
      nom:              [{ value: nom, disabled: true },      Validators.required],
      statut:           [statut],
      courriel:         [{ value: courriel, disabled: true }, [Validators.required, Validators.email]],
      bibliotheque:     [BIBLIOTHEQUE_PEB, Validators.required],
      fonds_budgetaire: ['MO-093',     [Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')]],
      priorite_demande: ['Urgent',     Validators.required],
      titre_document:     ['', Validators.maxLength(500)],
      sous_titre:         ['', Validators.maxLength(500)],
      editeur:            ['', Validators.maxLength(300)],
      isbn_issn:          ['', Validators.maxLength(IDENTIFIANT_MAX)],
      date_publication:   [''],
      // Plus saisie (retirée du formulaire) : toujours Monographie, conservée pour les rapports.
      categorie_document: ['Monographie'],
      type_monographie:   ['Livre'],
      gobi_vu_format_numerique:   [''],
      gobi_version_moins_365_usd: [''],
      libraires_version_moins_500_cad: [''],
      reference_tipasa:         [''],
      format_support:            [FORMATS.electronique],
      // Masquée dans le formulaire : déduite du format (Imprimé = Oui, Électronique = Non).
      creation_notice_dtdm:      [false],
      devise_originale:      [''],
      devise_autre_precision: [''],
      prix_devise_originale: [null, Validators.min(0.01)],
      prix_cad:              [null, Validators.min(0.01)],
      source_information: ['', Validators.pattern('https?://.+')],
      note_commentaire:   ['', Validators.maxLength(1000)],
      statut_bibliotheque: ['Saisie en cours - En attente'],
      bibliotheque_note_interne:    ['', Validators.maxLength(1000)],
    });

    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || []).map(b => b.nom);
      // Nouvelle demande : libellé exact de la bibliothèque PEB dans la configuration.
      const ctrl = this.form.get('bibliotheque')!;
      if (!this.editId && ctrl.value === BIBLIOTHEQUE_PEB) ctrl.setValue(this.bibliothequePeb);
    });

    this.form.get('format_support')!.valueChanges.subscribe(val => {
      this.showImprime      = val === FORMATS.imprime || val === FORMATS.mixte;
      this.form.get('creation_notice_dtdm')!.setValue(creationNoticeParDefaut(val), { emitEvent: false });
    });

    this.form.get('prix_devise_originale')!.valueChanges.subscribe(() => this.convertirPrix());
    this.form.get('devise_originale')!.valueChanges.subscribe(() => {
      this.form.get('prix_cad')?.setValue(null, { emitEvent: false });
      this.updateDeviseAutreValidator();
      this.convertirPrix();
    });
    this.configService.getTauxRates().subscribe(rates => {
      this.tauxRates = rates;
      this.convertirPrix();
    });
    this.updateDeviseAutreValidator();

    this.form.get('statut_bibliotheque')!.valueChanges.subscribe(() => this.appliquerValidationConditionnelle());
    this.form.get('gobi_vu_format_numerique')!.valueChanges.subscribe(() => this.majValidationPlateforme());
    this.appliquerValidationConditionnelle();

    this.route.queryParams.pipe(take(1)).subscribe(params => {
      if (params['id']) {
        this.editId = +params['id'];
        this.loadDemande(this.editId);
      }
    });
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
        const deviseConnue = this.devises.some(d => d.code === bd.devise_originale);
        this.form.patchValue({
          bibliotheque:               bd.bibliotheque,
          fonds_budgetaire:           bd.fonds_budgetaire,
          priorite_demande:           bd.priorite_demande,
          titre_document:             bd.titre_document,
          sous_titre:                 bd.sous_titre,
          editeur:                    bd.editeur,
          isbn_issn:                  bd.isbn_issn,
          date_publication:           bd.date_publication,
          categorie_document:         bd.categorie_document,
          // Ancienne réponse Oui / Non : la plateforme est à choisir de nouveau.
          gobi_vu_format_numerique:   LISTE_PLATEFORMES_PEB.includes(sd.gobi_vu_format_numerique) ? sd.gobi_vu_format_numerique : '',
          // Ancienne valeur « Ne s'applique pas » (option retirée) : à choisir de nouveau.
          gobi_version_moins_365_usd: sd.gobi_version_moins_365_usd === "Ne s'applique pas" ? '' : (sd.gobi_version_moins_365_usd ?? ''),
          libraires_version_moins_500_cad: sd.libraires_version_moins_500_cad ?? '',
          type_monographie:           sd.type_monographie || 'Livre',
          reference_tipasa:           sd.reference_tipasa,
          creation_notice_dtdm:       bd.creation_notice_dtdm,
          devise_originale:           deviseConnue || !bd.devise_originale ? bd.devise_originale : 'Autre',
          devise_autre_precision:     deviseConnue || !bd.devise_originale ? '' : bd.devise_originale,
          prix_devise_originale:      bd.prix_devise_originale,
          prix_cad:                   bd.prix_cad,
          source_information:         bd.source_information,
          note_commentaire:           bd.note_commentaire,
          statut_bibliotheque:        statutBibliothequeCanonique(bd.statut_bibliotheque),
          bibliotheque_note_interne:           bd.bibliotheque_note_interne,
        });
        this.updateDeviseAutreValidator();
      }
    });
  }

  private convertirPrix(): void {
    const prix   = this.form.get('prix_devise_originale')?.value;
    const devise = this.form.get('devise_originale')?.value;
    const result = convertirPrixCad(prix, devise, this.tauxRates);
    if (result != null) this.form.get('prix_cad')?.setValue(result, { emitEvent: false });
  }

  get deviseConvertible(): boolean {
    return estDeviseConvertible(this.form.get('devise_originale')?.value, this.tauxRates);
  }

  /** Champs obligatoires seulement quand la demande est soumise aux ACQ — même règle que
   *  Nouvel achat unique : en brouillon, ils sont marqués « (*) » en gris. */
  get exigeTousLesChamps(): boolean {
    return this.form.get('statut_bibliotheque')?.value === 'Soumettre aux ACQ';
  }

  private appliquerValidationConditionnelle(): void {
    const exige = this.exigeTousLesChamps;
    const champs: { nom: string; validators: any[] }[] = [
      { nom: 'titre_document',           validators: [Validators.maxLength(500)] },
      { nom: 'editeur',                  validators: [Validators.maxLength(300)] },
      { nom: 'isbn_issn',                validators: [Validators.maxLength(IDENTIFIANT_MAX)] },
      { nom: 'date_publication',         validators: [] },
      { nom: 'type_monographie',         validators: [] },
      { nom: 'gobi_vu_format_numerique', validators: [] },
      { nom: 'source_information',       validators: [Validators.pattern('https?://.+')] },
      { nom: 'format_support',           validators: [] },
      { nom: 'devise_originale',         validators: [] },
      { nom: 'prix_devise_originale',    validators: [Validators.min(0.01)] },
      { nom: 'prix_cad',                 validators: [Validators.min(0.01)] },
      { nom: 'fonds_budgetaire',         validators: [Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')] },
    ];
    champs.forEach(({ nom, validators }) => {
      const ctrl = this.form.get(nom)!;
      ctrl.setValidators(exige ? [Validators.required, ...validators] : validators);
      ctrl.updateValueAndValidity({ emitEvent: false });
    });
    this.updateDeviseAutreValidator();
    this.majValidationPlateforme();
  }

  /** Seule la question de la plateforme choisie est envoyée, l'autre est vidée. */
  private reponsesPrix(v: any): { gobi_version_moins_365_usd: string | null; libraires_version_moins_500_cad: string | null } {
    return {
      gobi_version_moins_365_usd:      v.gobi_vu_format_numerique === PLATEFORMES_PEB.gobi ? (v.gobi_version_moins_365_usd || null) : null,
      libraires_version_moins_500_cad: v.gobi_vu_format_numerique === PLATEFORMES_PEB.libraires ? (v.libraires_version_moins_500_cad || null) : null,
    };
  }

  /** Bibliothèque PEB telle qu'elle figure dans la liste configurée (casse ou accents près). */
  private get bibliothequePeb(): string {
    const cle = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    return this.bibliotheques.find(b => cle(b) === cle(BIBLIOTHEQUE_PEB)) ?? BIBLIOTHEQUE_PEB;
  }

  /** Question de prix de la plateforme choisie : moins de 365 USD (GOBI) ou de 500 CAD
   *  (Leslibraires.ca), obligatoire à la soumission. */
  private majValidationPlateforme(): void {
    const plateforme = this.form.get('gobi_vu_format_numerique')!.value;
    const questions: [string, string][] = [
      ['gobi_version_moins_365_usd', PLATEFORMES_PEB.gobi],
      ['libraires_version_moins_500_cad', PLATEFORMES_PEB.libraires],
    ];
    for (const [nom, pour] of questions) {
      const ctrl = this.form.get(nom)!;
      if (plateforme === pour) {
        ctrl.setValidators(this.exigeTousLesChamps ? [Validators.required] : []);
      } else {
        ctrl.clearValidators();
        if (ctrl.value) ctrl.setValue('', { emitEvent: false });
      }
      ctrl.updateValueAndValidity({ emitEvent: false });
    }
  }

  private updateDeviseAutreValidator(): void {
    const ctrl = this.form.get('devise_autre_precision');
    if (!ctrl) return;
    if (this.form.get('devise_originale')?.value === 'Autre') {
      ctrl.setValidators(this.exigeTousLesChamps ? [Validators.required, Validators.maxLength(100)] : [Validators.maxLength(100)]);
    } else {
      ctrl.clearValidators();
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  private deviseAEnvoyer(v: any): string {
    return v.devise_originale === 'Autre' ? (v.devise_autre_precision || 'Autre') : v.devise_originale;
  }


  stripDashes(event: Event): void {
    const input    = event.target as HTMLInputElement;
    const stripped = nettoyerIdentifiant(input.value);
    if (stripped !== input.value) {
      this.form.get('isbn_issn')?.setValue(stripped, { emitEvent: true });
    }
  }

  get f() { return this.form.controls; }

  isInvalid(field: string): boolean {
    const c = this.form.get(field);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  onReset(): void {
    this.submitted        = false;
    this.success          = false;
    this.error            = false;
    this.showImprime      = false;
    this.form.reset({
      // form.reset() efface aussi les champs désactivés (nom/courriel) s'ils ne sont pas
      // explicitement fournis ici — on les réinjecte depuis l'authentification.
      nom:                   `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim(),
      courriel:              sessionStorage.getItem('courrielAdmin') ?? '',
      bibliotheque:         this.bibliothequePeb,
      priorite_demande:     'Urgent',
      categorie_document:   'Monographie',
      fonds_budgetaire:     'MO-093',
      format_support:       FORMATS.electronique,
      creation_notice_dtdm: false,
      gobi_version_moins_365_usd: '',
      libraires_version_moins_500_cad: '',
      type_monographie:     'Livre',
      statut_bibliotheque:  'Saisie en cours - En attente',
    });
  }

  onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) return;

    this.isLoading = true;
    const v = this.form.getRawValue();

    this.derniereTitre        = v.titre_document;
    this.derniereBibliotheque = v.bibliotheque;

    const payload = {
      baseData: {
        formulaire_type:            'PEB Tipasa numérique',
        demandeur:                  v.nom,
        bibliotheque:               v.bibliotheque,
        fonds_budgetaire:           v.fonds_budgetaire,
        priorite_demande:           v.priorite_demande,
        titre_document:             v.titre_document,
        sous_titre:                 v.sous_titre,
        editeur:                    v.editeur,
        isbn_issn:                  v.isbn_issn,
        date_publication:           v.date_publication,
        categorie_document:         v.categorie_document,
        format_support:             v.format_support,
        creation_notice_dtdm:       v.creation_notice_dtdm,
        prix_cad:                   v.prix_cad,
        devise_originale:           this.deviseAEnvoyer(v),
        prix_devise_originale:      v.prix_devise_originale,
        source_information:         v.source_information,
        note_commentaire:           v.note_commentaire,
        statut_bibliotheque:        v.statut_bibliotheque,
        bibliotheque_note_interne:           v.bibliotheque_note_interne,
        statut_acq:                 'En attente',
        send_notification:          v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        reference_tipasa:           v.reference_tipasa,
        gobi_vu_format_numerique:   v.gobi_vu_format_numerique,
        ...this.reponsesPrix(v),
        type_monographie:           v.type_monographie || null,
        acq_responsable_courriel:   null,
      },
    };

    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerPebTipasa(payload);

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
    const payload = {
      baseData: {
        formulaire_type:            'PEB Tipasa numérique',
        demandeur:                  v.nom,
        bibliotheque:               v.bibliotheque,
        fonds_budgetaire:           v.fonds_budgetaire,
        priorite_demande:           v.priorite_demande,
        titre_document:             v.titre_document,
        sous_titre:                 v.sous_titre,
        editeur:                    v.editeur,
        isbn_issn:                  v.isbn_issn,
        date_publication:           v.date_publication,
        categorie_document:         v.categorie_document,
        format_support:             v.format_support,
        creation_notice_dtdm:       v.creation_notice_dtdm,
        prix_cad:                   v.prix_cad,
        devise_originale:           this.deviseAEnvoyer(v),
        prix_devise_originale:      v.prix_devise_originale,
        source_information:         v.source_information,
        note_commentaire:           v.note_commentaire,
        statut_bibliotheque:        v.statut_bibliotheque || 'Saisie en cours - En attente',
        bibliotheque_note_interne:           v.bibliotheque_note_interne,
        statut_acq:                 'En attente',
        send_notification:          v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        reference_tipasa:           v.reference_tipasa,
        gobi_vu_format_numerique:   v.gobi_vu_format_numerique,
        ...this.reponsesPrix(v),
        type_monographie:           v.type_monographie || null,
        acq_responsable_courriel:   null,
      },
    };
    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerPebTipasa(payload);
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
