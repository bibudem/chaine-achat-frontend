import { TranslateService } from '@ngx-translate/core';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs/operators';
import { ReponsesService } from '../../../../services/reponses.service';
import { ConfigService, TauxRates } from '../../../../services/config.service';
import { BibliothequesService } from '../../../../services/bibliotheques.service';
import { ListeChoixOptions, STATUTS_BIBLIOTHEQUE, statutBibliothequeCanonique, FORMATS } from '../../../../lib/ListeChoixOptions';
import { convertirPrixCad, estDeviseConvertible } from '../../../../lib/ConversionDevise';
import { IDENTIFIANT_MAX, nettoyerIdentifiant } from '../../../../lib/IdentifiantDocument';
import { AuteurDemande, auteurSiAutre, messageServeur } from '../../../../lib/EditionCollaborative';

@Component({
  selector: 'app-requete-accessibilite',
  templateUrl: './requete-accessibilite.component.html',
  styleUrls: ['./requete-accessibilite.component.css']
})
export class RequeteAccessibiliteComponent implements OnInit {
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
  /** Taux de change vers CAD par devise — voir ConfigService.getTauxRates(). */
  tauxRates: TauxRates = { CAD: 1, USD: 1.368 };

  /** Chargée dynamiquement — voir Configuration > Bibliothèques. */
  bibliotheques: string[] = [];

  /** Liste volontairement restreinte pour ce formulaire (voir spec Accessibilité) — pas de
   *  Zine/Autres/Ne s'applique pas, et ajoute CD-Rom/DVD-Rom, absent de la liste générale
   *  (options.sousTypesMonographie). */
  typesMonographie: string[] = new ListeChoixOptions().typesMonographieAccessibilite;

  priorites: string[] = ['Régulier', 'Prioritaire', 'Urgent'];

  besoinsFormat: string[] = [
    "Électronique : écrire à l'éditeur pour version numérique gratuite",
    'Électronique : acheter licence institutionnelle standard + version numérique gratuite',
    'Électronique : acheter licence institutionnelle standard',
    'Imprimé/support physique : acheter exemplaires + version numérique gratuite',
    "Imprimé/support physique : acheter exemplaire sans version numérique"
  ];

  readonly OUI_NON_NA = ['OUI', 'NON', "Ne s'applique pas"];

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
      error: (err) => { console.error('[RequeteAccessibilite] uploaderPiecesJointes:', err); onDone(true); }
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

    this.bibliothequesService.getAll().subscribe(res => {
      this.bibliotheques = (res.data || []).map(b => b.nom);
    });

    this.form = this.fb.group({
      nom:              [{ value: nom, disabled: true },      Validators.required],
      statut:           [statut],
      courriel:         [{ value: courriel, disabled: true }, [Validators.required, Validators.email]],
      bibliotheque:     ['Service Accessibilité', Validators.required],
      fonds_budgetaire: ['MO-097',      [Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')]],
      priorite_demande: ['Urgent',     Validators.required],
      titre_document:     ['', Validators.maxLength(500)],
      sous_titre:         ['', Validators.maxLength(500)],
      editeur:            ['', Validators.maxLength(300)],
      isbn_issn:          ['', Validators.maxLength(IDENTIFIANT_MAX)],
      date_publication:   [''],
      type_monographie:   ['Livre'],
      reference_usager:                 [''],
      besoin_specifique_format:         [''],
      permalien_sofia:                  ['', Validators.pattern('https?://.+')],
      fournisseur_contacte_sans_succes: [''],
      exemplaire_detenu:                [''],
      exemplaire_electronique_detenu:   [''],
      verification_caeb:                [''],
      verification_sqla:                [''],
      verification_emma:                [''],
      // format_support n'est plus saisi directement (voir "besoin spécifique/format" qui le
      // pilote) — conservé en champ caché, dérivé automatiquement, pour ne pas casser les
      // rapports/filtres existants qui lisent tbl_items.format_support.
      format_support:             [FORMATS.electronique],
      nombre_utilisateurs:        ['Accès illimité'],
      format_pret_numerique:      ["Ne s'applique pas"],
      devise_originale:      [''],
      devise_autre_precision: [''],
      prix_devise_originale: [null, Validators.min(0.01)],
      prix_cad:              [null, Validators.min(0.01)],
      source_information: [''],
      note_commentaire:   ['', Validators.maxLength(1000)],
      statut_bibliotheque: ['Saisie en cours - En attente'],
      bibliotheque_note_interne:    ['', Validators.maxLength(1000)],
    });

    this.form.get('besoin_specifique_format')!.valueChanges.subscribe(val => this.updateBesoinSpecifiqueDerive(val));
    this.updateBesoinSpecifiqueDerive(this.form.get('besoin_specifique_format')!.value);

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
        const deviseConnue = this.devises.some(d => d.code === bd.devise_originale);
        this.form.patchValue({
          bibliotheque:                     bd.bibliotheque,
          fonds_budgetaire:                 bd.fonds_budgetaire,
          priorite_demande:                 bd.priorite_demande,
          titre_document:                   bd.titre_document,
          sous_titre:                       bd.sous_titre,
          editeur:                          bd.editeur,
          isbn_issn:                        bd.isbn_issn,
          date_publication:                 bd.date_publication,
          type_monographie:                 sd.type_monographie || 'Livre',
          nombre_utilisateurs:              bd.nombre_utilisateurs,
          reference_usager:                 sd.reference_usager,
          besoin_specifique_format:         sd.besoin_specifique_format,
          permalien_sofia:                  sd.permalien_sofia,
          fournisseur_contacte_sans_succes: sd.fournisseur_contacte_sans_succes,
          exemplaire_detenu:                sd.exemplaire_detenu,
          exemplaire_electronique_detenu:   sd.exemplaire_electronique_detenu,
          verification_caeb:                sd.verification_caeb,
          verification_sqla:                sd.verification_sqla,
          verification_emma:                sd.verification_emma,
          format_pret_numerique:            bd.format_pret_numerique,
          devise_originale:                 deviseConnue || !bd.devise_originale ? bd.devise_originale : 'Autre',
          devise_autre_precision:           deviseConnue || !bd.devise_originale ? '' : bd.devise_originale,
          prix_devise_originale:            bd.prix_devise_originale,
          prix_cad:                         bd.prix_cad,
          source_information:               bd.source_information,
          note_commentaire:                 bd.note_commentaire,
          statut_bibliotheque:              statutBibliothequeCanonique(bd.statut_bibliotheque),
          bibliotheque_note_interne:                 bd.bibliotheque_note_interne,
        });
        this.updateBesoinSpecifiqueDerive(this.form.get('besoin_specifique_format')!.value);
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
      { nom: 'fonds_budgetaire',         validators: [Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')] },
      { nom: 'titre_document',           validators: [Validators.maxLength(500)] },
      { nom: 'editeur',                  validators: [Validators.maxLength(300)] },
      { nom: 'isbn_issn',                validators: [Validators.maxLength(IDENTIFIANT_MAX)] },
      { nom: 'date_publication',         validators: [] },
      { nom: 'type_monographie',         validators: [] },
      { nom: 'source_information',       validators: [] },
      { nom: 'besoin_specifique_format', validators: [] },
    ];
    champs.forEach(({ nom, validators }) => {
      const ctrl = this.form.get(nom)!;
      ctrl.setValidators(exige ? [Validators.required, ...validators] : validators);
      ctrl.updateValueAndValidity({ emitEvent: false });
    });
    // Devise / prix : obligatoires pour un achat seulement (voir updateBesoinSpecifiqueDerive).
    this.updateBesoinSpecifiqueDerive(this.form.get('besoin_specifique_format')!.value);
  }

  private updateDeviseAutreValidator(): void {
    const ctrl = this.form.get('devise_autre_precision');
    if (!ctrl) return;
    // Section financière masquée hors achat (voir estAchat) : jamais requise dans ce cas.
    if (this.form.get('devise_originale')?.value === 'Autre') {
      ctrl.setValidators(this.exigeTousLesChamps && this.estAchat ? [Validators.required, Validators.maxLength(100)] : [Validators.maxLength(100)]);
    } else {
      ctrl.clearValidators();
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  private deviseAEnvoyer(v: any): string {
    return v.devise_originale === 'Autre' ? (v.devise_autre_precision || 'Autre') : v.devise_originale;
  }


  /** Dérive l'état (achat / électronique / institutionnel) à partir du champ
   *  "besoin spécifique / format", qui remplace l'ancien toggle Format et support et
   *  pilote maintenant toutes les sections conditionnelles du formulaire. */
  private updateBesoinSpecifiqueDerive(val: string | null): void {
    const estImprime      = !!val && val.startsWith('Imprimé');
    const estElectronique = !!val && val.startsWith('Électronique');
    const estAchat         = !!val && val !== this.besoinsFormat[0];

    this.showElectronique = estElectronique;
    this.showImprime      = estImprime;

    this.form.get('format_support')!.setValue(
      estImprime ? FORMATS.imprime : FORMATS.electronique,
      { emitEvent: false }
    );

    const devise   = this.form.get('devise_originale')!;
    const prixOrig = this.form.get('prix_devise_originale')!;
    const prixCad  = this.form.get('prix_cad')!;
    // Obligatoires pour un achat, et seulement à la soumission aux ACQ.
    if (estAchat && this.exigeTousLesChamps) {
      devise.setValidators([Validators.required]);
      prixOrig.setValidators([Validators.required, Validators.min(0.01)]);
      prixCad.setValidators([Validators.required, Validators.min(0.01)]);
    } else {
      devise.clearValidators();
      prixOrig.setValidators([Validators.min(0.01)]);
      prixCad.setValidators([Validators.min(0.01)]);
    }
    devise.updateValueAndValidity({ emitEvent: false });
    prixOrig.updateValueAndValidity({ emitEvent: false });
    prixCad.updateValueAndValidity({ emitEvent: false });
    this.updateDeviseAutreValidator();
  }

  /** Achat requis (prix/devise) : toute option sauf « écrire à l'éditeur pour version
   *  numérique gratuite », qui est la seule option sans coût. */
  get estAchat(): boolean {
    const val = this.form?.get('besoin_specifique_format')?.value;
    return !!val && val !== this.besoinsFormat[0];
  }

  /** Licence institutionnelle électronique : pilote nombre d'utilisateurs et
   *  format PrêtNumérique. */
  get estElectroniqueInstitutionnel(): boolean {
    const val = this.form?.get('besoin_specifique_format')?.value;
    return val === this.besoinsFormat[1] || val === this.besoinsFormat[2];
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
    this.showElectronique = false;
    this.showImprime      = true;
    this.form.reset({
      // form.reset() efface aussi les champs désactivés (nom/courriel) s'ils ne sont pas
      // explicitement fournis ici — on les réinjecte depuis l'authentification.
      nom:                    `${sessionStorage.getItem('prenomAdmin') ?? ''} ${sessionStorage.getItem('nomAdmin') ?? ''}`.trim(),
      courriel:               sessionStorage.getItem('courrielAdmin') ?? '',
      bibliotheque:           'Service Accessibilité',
      fonds_budgetaire:       'MO-097',
      priorite_demande:      'Urgent',
      format_support:        FORMATS.electronique,
      nombre_utilisateurs:   'Accès illimité',
      format_pret_numerique: "Ne s'applique pas",
      type_monographie:      'Livre',
      statut_bibliotheque:   'Saisie en cours - En attente',
    });
    this.updateBesoinSpecifiqueDerive(null);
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
        formulaire_type:            'Requête ACQ Accessibilité',
        demandeur:                  v.nom,
        bibliotheque:               v.bibliotheque,
        fonds_budgetaire:           v.fonds_budgetaire,
        priorite_demande:           v.priorite_demande,
        titre_document:             v.titre_document,
        sous_titre:                 v.sous_titre,
        editeur:                    v.editeur,
        isbn_issn:                  v.isbn_issn,
        date_publication:           v.date_publication,
        nombre_utilisateurs:        this.estElectroniqueInstitutionnel ? v.nombre_utilisateurs : null,
        format_support:             v.format_support,
        format_pret_numerique:      this.estElectroniqueInstitutionnel ? v.format_pret_numerique : null,
        prix_cad:                   this.estAchat ? v.prix_cad : null,
        devise_originale:           this.estAchat ? this.deviseAEnvoyer(v) : null,
        prix_devise_originale:      this.estAchat ? v.prix_devise_originale : null,
        source_information:         v.source_information,
        note_commentaire:           v.note_commentaire,
        statut_bibliotheque:        v.statut_bibliotheque,
        bibliotheque_note_interne:           v.bibliotheque_note_interne,
        statut_acq:                 'En attente',
        send_notification:          v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        reference_usager:                 v.reference_usager,
        besoin_specifique_format:         v.besoin_specifique_format,
        permalien_sofia:                  v.permalien_sofia,
        fournisseur_contacte_sans_succes: v.fournisseur_contacte_sans_succes,
        exemplaire_detenu:                v.exemplaire_detenu,
        exemplaire_electronique_detenu:   v.exemplaire_electronique_detenu,
        verification_caeb:                v.verification_caeb,
        verification_sqla:                v.verification_sqla,
        verification_emma:                v.verification_emma,
        acq_numerisation_recommandee:     null,
        acq_date_demande_editeur:         null,
        acq_date_livraison_estimee:       null,
        acq_responsable_courriel:         null,
        type_monographie:                 v.type_monographie,
      },
    };

    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerRequeteAccessibilite(payload);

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
        formulaire_type:            'Requête ACQ Accessibilité',
        demandeur:                  v.nom,
        bibliotheque:               v.bibliotheque,
        fonds_budgetaire:           v.fonds_budgetaire,
        priorite_demande:           v.priorite_demande,
        titre_document:             v.titre_document,
        sous_titre:                 v.sous_titre,
        editeur:                    v.editeur,
        isbn_issn:                  v.isbn_issn,
        date_publication:           v.date_publication,
        nombre_utilisateurs:        this.estElectroniqueInstitutionnel ? v.nombre_utilisateurs : null,
        format_support:             v.format_support,
        format_pret_numerique:      this.estElectroniqueInstitutionnel ? v.format_pret_numerique : null,
        prix_cad:                   this.estAchat ? v.prix_cad : null,
        devise_originale:           this.estAchat ? this.deviseAEnvoyer(v) : null,
        prix_devise_originale:      this.estAchat ? v.prix_devise_originale : null,
        source_information:         v.source_information,
        note_commentaire:           v.note_commentaire,
        statut_bibliotheque:        v.statut_bibliotheque || 'Saisie en cours - En attente',
        bibliotheque_note_interne:           v.bibliotheque_note_interne,
        statut_acq:                 'En attente',
        send_notification:          v.statut_bibliotheque === 'Soumettre aux ACQ',
      },
      specificData: {
        reference_usager:                 v.reference_usager,
        besoin_specifique_format:         v.besoin_specifique_format,
        permalien_sofia:                  v.permalien_sofia,
        fournisseur_contacte_sans_succes: v.fournisseur_contacte_sans_succes,
        exemplaire_detenu:                v.exemplaire_detenu,
        exemplaire_electronique_detenu:   v.exemplaire_electronique_detenu,
        verification_caeb:                v.verification_caeb,
        verification_sqla:                v.verification_sqla,
        verification_emma:                v.verification_emma,
        acq_numerisation_recommandee:     null,
        acq_date_demande_editeur:         null,
        acq_date_livraison_estimee:       null,
        acq_responsable_courriel:         null,
        type_monographie:                 v.type_monographie,
      },
    };
    const obs = this.editId
      ? this.reponsesService.updateReponse(this.editId, payload, this.version)
      : this.reponsesService.envoyerRequeteAccessibilite(payload);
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
