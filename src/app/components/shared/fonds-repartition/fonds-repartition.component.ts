import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { AbstractControl, FormArray, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { ConfigService, TauxRates } from '../../../services/config.service';
import { ListeChoixOptions } from '../../../lib/ListeChoixOptions';
import { convertirPrixCad, estDeviseConvertible } from '../../../lib/ConversionDevise';

/**
 * Répartition d'une demande entre plusieurs fonds budgétaires (fonds partagés) —
 * Nouvel achat unique, Nouvel abonnement, Modification et CCOL uniquement.
 * Chaque ligne est indépendante (sa propre devise/prix/prix CAD/fonds/pourcentage) ;
 * le montant total payé = la somme des prix CAD de toutes les lignes. Le pourcentage de
 * chaque ligne est calculé à partir de son prix CAD (part du total payé, entier, minimum
 * 1 %, total 100 — voir calculerPourcentages) dès qu'un prix change ; il reste modifiable
 * à la main (la dernière ligne, ou l'avant-dernière, prend le complément à 100, voir
 * onPourcentageSaisi) et un écart avec les prix est signalé (pourcentagesEcartPrix).
 * Avec une seule ligne (cas normal), le composant s'insère dans la même rangée
 * Bootstrap que le reste d'"Informations financières" (voir :host display:contents
 * dans le CSS) ; dès qu'un 2e fonds est ajouté, chaque ligne devient une rangée
 * complète (Devise/Prix/Prix CAD/Fonds budgétaire/Pourcentage).
 *
 * Mode total (modeTotal, Nouvel achat unique) : la devise et le prix total se saisissent une
 * fois au-dessus (PrixQuantiteComponent) et les fonds se partagent ce total. Un seul fonds :
 * seul le fonds se choisit, il reçoit tout le total. Plusieurs fonds : la part de chacun se
 * saisit en montant (devise originale), la dernière ligne prend le reste ; la part en CAD
 * (au prorata du total CAD) et le pourcentage sont calculés.
 */
@Component({
  selector: 'app-fonds-repartition',
  templateUrl: './fonds-repartition.component.html',
  styleUrls: ['./fonds-repartition.component.css']
})
export class FondsRepartitionComponent implements OnInit, OnChanges, OnDestroy {
  @Input() fondsArray!: FormArray;
  @Input() submitted = false;
  /** Quand false (brouillon), aucune ligne de répartition n'est obligatoire — voir
   *  la validation conditionnelle selon Statut de la demande dans le formulaire parent.
   *  Les formulaires parents réappliquent eux-mêmes `appliquerValidation()` après tout
   *  reconstruction du FormArray (chargement d'une demande, réinitialisation) : cet
   *  @Input ne sert qu'à la ligne ajoutée localement par `ajouter()`. */
  @Input() exigeTousLesChamps = true;
  /** Section sans objet pour la demande (ex. Modification et CCOL hors achat) : champs
   *  facultatifs, sans marque « requis à la soumission ». */
  @Input() facultatif = false;

  /** Mode total (Nouvel achat unique) et valeurs de la rangée Prix qui le pilotent. */
  @Input() modeTotal = false;
  @Input() deviseTotale = '';
  @Input() deviseAutreTotale = '';
  @Input() totalDevise: number | null = null;
  @Input() totalCad: number | null = null;

  devises = new ListeChoixOptions().devisesOptions;
  tauxRates: TauxRates = { CAD: 1, USD: 1.368 };
  private abonnementLignes?: Subscription;

  constructor(private configService: ConfigService) {}

  ngOnInit(): void {
    // Le parent vide/remplit toujours ce même FormArray (chargement, réinitialisation) :
    // le validateur ajouté ici reste en place.
    if (!this.fondsArray.hasValidator(FondsRepartitionComponent.totalMax100)) {
      this.fondsArray.addValidators(FondsRepartitionComponent.totalMax100);
      this.fondsArray.updateValueAndValidity();
    }
    // Pas de recalcul au chargement : les pourcentages enregistrés (éventuellement corrigés à
    // la main) sont conservés ; un écart avec les prix est signalé (pourcentagesEcartPrix).
    this.configService.getTauxRates().subscribe(rates => {
      this.tauxRates = rates;
      if (!this.modeTotal) this.lignes.forEach(l => this.convertirPrix(l));
    });
    // Mode total : toute modification des lignes (part saisie, ligne ajoutée/retirée, demande
    // chargée) recalcule la répartition. Abonnement permanent : le mode peut s'activer après
    // coup (admin, changement de type vers Achat unique). Valeurs écrites sans événement.
    this.abonnementLignes = this.fondsArray.valueChanges.subscribe(() => {
      if (this.modeTotal) this.synchroniserTotal();
    });
    if (this.modeTotal) this.synchroniserTotal();
  }

  ngOnChanges(): void {
    if (this.modeTotal && this.fondsArray) this.synchroniserTotal();
  }

  ngOnDestroy(): void {
    this.abonnementLignes?.unsubscribe();
  }

  private static arrondi(v: number): number {
    return Math.round(v * 100) / 100;
  }

  /** Mode total : devise de la rangée Prix sur chaque ligne, un seul fonds = tout le total ;
   *  plusieurs fonds = la dernière ligne prend le reste, part CAD au prorata du total CAD. */
  private synchroniserTotal(): void {
    const lignes = this.lignes;
    if (!lignes.length) return;
    const ecrire = (l: FormGroup, champ: string, valeur: unknown) => {
      const c = l.get(champ);
      if (c && c.value !== valeur) c.setValue(valeur, { emitEvent: false });
    };
    lignes.forEach(l => {
      ecrire(l, 'devise_originale', this.deviseTotale || '');
      ecrire(l, 'devise_autre_precision', this.deviseTotale === 'Autre' ? (this.deviseAutreTotale || '') : '');
    });

    const total = this.totalDevise != null && this.totalDevise > 0 ? Number(this.totalDevise) : null;
    const totalCad = this.totalCad != null && this.totalCad > 0 ? Number(this.totalCad) : null;
    if (lignes.length === 1) {
      ecrire(lignes[0], 'prix_devise_originale', total);
      ecrire(lignes[0], 'prix_cad', totalCad);
    } else {
      const a = FondsRepartitionComponent.arrondi;
      const derniere = lignes[lignes.length - 1];
      const autres = lignes.slice(0, -1);
      const sommeAutres = autres.reduce((s, l) => s + (Number(l.get('prix_devise_originale')?.value) || 0), 0);
      ecrire(derniere, 'prix_devise_originale', total != null ? a(total - sommeAutres) : null);
      let cadAutres = 0;
      autres.forEach(l => {
        const part = Number(l.get('prix_devise_originale')?.value) || 0;
        const cad = total && totalCad != null && part > 0 ? a(totalCad * part / total) : null;
        cadAutres += cad ?? 0;
        ecrire(l, 'prix_cad', cad);
      });
      ecrire(derniere, 'prix_cad', total && totalCad != null ? a(totalCad - cadAutres) : null);
    }
    this.recalculerPourcentages();
  }

  /** Mode total : prix total en devise originale de la rangée Prix (affiché sous les fonds). */
  get libelleDevise(): string {
    return this.deviseTotale === 'Autre' ? (this.deviseAutreTotale || 'Autre') : (this.deviseTotale || '');
  }

  /** Mode total : part de la dernière ligne négative ou nulle = les autres parts dépassent le total. */
  get partsDepassentTotal(): boolean {
    if (!this.modeTotal || !this.partage) return false;
    const derniere = Number(this.lignes[this.lignes.length - 1].get('prix_devise_originale')?.value);
    return this.totalDevise != null && this.totalDevise > 0 && !(derniere > 0);
  }

  /** Somme d'un champ numérique sur toutes les lignes, arrondie au centième. */
  private static somme(lignes: AbstractControl[], champ: string): number {
    const total = lignes.reduce((s, l) => s + (Number(l.get(champ)?.value) || 0), 0);
    return Math.round(total * 100) / 100;
  }

  /** Total des pourcentages > 100 % (avec 2 fonds ou plus) : erreur bloquante. */
  static totalMax100(control: AbstractControl): ValidationErrors | null {
    const lignes = (control as FormArray).controls;
    return lignes.length > 1 && FondsRepartitionComponent.somme(lignes, 'pourcentage') > 100
      ? { totalPourcentageDepasse: true } : null;
  }

  private appliquerValidationLigne(ligne: FormGroup): void {
    FondsRepartitionComponent.appliquerValidation(ligne, this.exigeTousLesChamps);
  }

  /** Source unique de la logique de validation conditionnelle d'une ligne — appelée par
   *  l'instance (ajout d'une ligne) et directement par les formulaires parents après
   *  toute reconstruction du FormArray (chargement d'une demande, réinitialisation),
   *  puisque ces reconstructions ne passent pas par cette instance de composant. */
  static appliquerValidation(ligne: FormGroup, exige: boolean): void {
    const champs: { nom: string; validators: any[] }[] = [
      { nom: 'devise_originale',      validators: [] },
      { nom: 'prix_devise_originale', validators: [Validators.min(0.01)] },
      { nom: 'prix_cad',              validators: [Validators.min(0.01)] },
      { nom: 'fonds_budgetaire',      validators: [Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')] },
      { nom: 'pourcentage',           validators: FondsRepartitionComponent.validateursPourcentage },
    ];
    champs.forEach(({ nom, validators }) => {
      const ctrl = ligne.get(nom);
      if (!ctrl) return;
      ctrl.setValidators(exige ? [Validators.required, ...validators] : validators);
      ctrl.updateValueAndValidity({ emitEvent: false });
    });
    const autre = ligne.get('devise_autre_precision');
    if (autre) {
      if (ligne.get('devise_originale')?.value === 'Autre') {
        autre.setValidators(exige ? [Validators.required, Validators.maxLength(100)] : [Validators.maxLength(100)]);
      } else {
        autre.clearValidators();
      }
      autre.updateValueAndValidity({ emitEvent: false });
    }
  }

  // ── Fonds SN – No de projet Synchro ──────────────────────────────────────────
  // Affiché et obligatoire seulement si un fonds budgétaire SN-### est choisi.

  /** Lignes de fonds_repartition ; à défaut, le champ plat fonds_budgetaire (formulaire admin). */
  static contientFondsSN(form: AbstractControl): boolean {
    const lignes = (form.get('fonds_repartition') as FormArray | null)?.controls ?? [];
    const valeurs = lignes.length
      ? lignes.map(l => l.get('fonds_budgetaire')?.value)
      : [form.get('fonds_budgetaire')?.value];
    return valeurs.some(v => /^\s*SN-/i.test(v ?? ''));
  }

  /** Reste visible s'il contient déjà une valeur, pour ne jamais envoyer une donnée masquée. */
  static afficherFondsSN(form: AbstractControl): boolean {
    return FondsRepartitionComponent.contientFondsSN(form) || !!form.get('fonds_sn_projet')?.value;
  }

  static majValidationFondsSN(form: AbstractControl, exige: boolean): void {
    const ctrl = form.get('fonds_sn_projet');
    if (!ctrl) return;
    const requis = exige && FondsRepartitionComponent.contientFondsSN(form);
    ctrl.setValidators(requis ? [Validators.required, Validators.maxLength(50)] : [Validators.maxLength(50)]);
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  get lignes(): FormGroup[] {
    return this.fondsArray.controls as FormGroup[];
  }

  /** La répartition n'est affichée/active qu'à partir de 2 fonds — avec une seule ligne,
   *  le pourcentage (toujours 100) n'apporte rien à l'usager. */
  get partage(): boolean {
    return this.lignes.length > 1;
  }

  get sommePourcentage(): number {
    return FondsRepartitionComponent.somme(this.lignes, 'pourcentage');
  }

  /** Avertissement seulement quand tous les pourcentages sont calculés (prix CAD saisis). */
  get sommeIncorrecte(): boolean {
    return this.partage && this.lignes.every(l => l.get('pourcentage')?.value != null)
        && this.sommePourcentage !== 100;
  }

  /** Total > 100 % : même règle que le validateur bloquant (totalMax100). */
  get sommeDepasse(): boolean {
    return this.fondsArray.hasError('totalPourcentageDepasse');
  }

  /** Pourcentage : nombre entier de 1 à 100. */
  static readonly validateursPourcentage = [Validators.min(1), Validators.max(100), Validators.pattern(/^\d+$/)];

  /** Pourcentages entiers à partir des prix CAD : part de chaque prix dans le total, arrondie
   *  à l'entier inférieur (minimum 1 %, une ligne à 0 % serait écartée à l'enregistrement),
   *  puis le reste réparti sur les plus grandes fractions pour que le total fasse 100
   *  (ex. 30 $ / 70 $ → 30 / 70 ; 3 × 10 $ → 34 / 33 / 33). Un seul fonds : 100. Tant qu'un
   *  prix manque, aucun pourcentage (null) : la part de chacun n'est pas encore connue. */
  static calculerPourcentages(prix: unknown[]): (number | null)[] {
    if (prix.length <= 1) return prix.map(() => 100);
    const valeurs = prix.map(p => (p === null || p === undefined || p === '' ? NaN : Number(p)));
    if (valeurs.some(v => !(v > 0))) return valeurs.map(() => null);
    const total = valeurs.reduce((s, v) => s + v, 0);
    const bruts = valeurs.map(v => (v / total) * 100);
    const res   = bruts.map(b => Math.max(1, Math.floor(b)));
    let reste   = 100 - res.reduce((s, v) => s + v, 0);
    const ordre = bruts.map((_, i) => i)
      .sort((a, b) => (bruts[b] - Math.floor(bruts[b])) - (bruts[a] - Math.floor(bruts[a])));
    for (let k = 0; reste > 0; k++, reste--) res[ordre[k % ordre.length]]++;
    while (reste < 0) { res[res.indexOf(Math.max(...res))]--; reste++; }
    return res;
  }

  private get pourcentagesCalcules(): (number | null)[] {
    return FondsRepartitionComponent.calculerPourcentages(this.lignes.map(l => l.get('prix_cad')?.value));
  }

  /** Recalcul depuis les prix CAD (prix modifié, ligne ajoutée/retirée, bouton « Recalculer »).
   *  Tant qu'un prix manque, les pourcentages déjà présents sont laissés tels quels. */
  recalculerPourcentages(): void {
    const pcts = this.pourcentagesCalcules;
    if (pcts.some(p => p == null)) return;
    this.lignes.forEach((l, i) => {
      const ctrl = l.get('pourcentage');
      if (ctrl && ctrl.value !== pcts[i]) {
        ctrl.setValue(pcts[i], { emitEvent: !this.modeTotal });
        ctrl.markAsTouched();
      }
    });
  }

  /** Pourcentages saisis à la main qui ne correspondent plus aux prix CAD : avertissement
   *  non bloquant, avec un bouton pour recalculer. */
  get pourcentagesEcartPrix(): boolean {
    if (!this.partage || this.modeTotal) return false;
    const pcts = this.pourcentagesCalcules;
    return pcts.every(p => p != null)
        && this.lignes.some((l, i) => Number(l.get('pourcentage')?.value) !== pcts[i]);
  }

  /** Répartition attendue selon les prix CAD, pour l'avertissement (ex. « 38 % / 62 % »). */
  get repartitionSelonPrix(): string {
    return this.pourcentagesCalcules.map(p => `${p} %`).join(' / ');
  }

  /** Saisie d'un pourcentage : une ligne « tampon » prend le complément pour que le total
   *  fasse 100 — la dernière ligne, ou l'avant-dernière si c'est la dernière qu'on saisit
   *  (2 fonds : 30 → 70). Si les autres lignes dépassent déjà 100, le tampon tombe à 0 et le
   *  total reste bloqué (totalMax100). */
  onPourcentageSaisi(index: number): void {
    if (!this.partage) return;
    const valeur = this.lignes[index].get('pourcentage')?.value;
    if (valeur === null || valeur === '' || isNaN(Number(valeur))) return;
    const derniere = this.lignes.length - 1;
    const tampon   = index === derniere ? derniere - 1 : derniere;
    const autres   = this.lignes.reduce((s, l, i) =>
      i === tampon ? s : s + (Math.round(Number(l.get('pourcentage')?.value)) || 0), 0);
    this.lignes[tampon].get('pourcentage')?.setValue(Math.min(100, Math.max(0, 100 - autres)));
  }

  /** Montant total réellement payé — toujours la somme des prix CAD de chaque ligne
   *  (vaut simplement le prix de l'unique ligne quand il n'y a pas de partage). */
  get sommePrixCad(): number {
    return FondsRepartitionComponent.somme(this.lignes, 'prix_cad');
  }

  deviseConvertible(ligne: FormGroup): boolean {
    return estDeviseConvertible(ligne.get('devise_originale')?.value, this.tauxRates);
  }

  private convertirPrix(ligne: FormGroup): void {
    const prix   = ligne.get('prix_devise_originale')?.value;
    const devise = ligne.get('devise_originale')?.value;
    const result = convertirPrixCad(prix, devise, this.tauxRates);
    if (result != null) ligne.get('prix_cad')?.setValue(result, { emitEvent: false });
  }

  onDeviseChange(ligne: FormGroup): void {
    ligne.get('prix_cad')?.setValue(null, { emitEvent: false });
    this.appliquerValidationLigne(ligne);
    this.convertirPrix(ligne);
    this.recalculerPourcentages();
  }

  /** Prix converti sans événement (convertirPrix) : recalcul explicite des pourcentages. */
  onPrixChange(ligne: FormGroup): void {
    this.convertirPrix(ligne);
    this.recalculerPourcentages();
  }

  ajouter(): void {
    // Mode total : la ligne qui prenait le reste devient saisissable (vide) et la nouvelle
    // ligne prend le reste du total.
    if (this.modeTotal) {
      this.lignes[this.lignes.length - 1]?.get('prix_devise_originale')?.setValue(null, { emitEvent: false });
    }
    const ligne = FondsRepartitionComponent.creerLigne({ pourcentage: null });
    this.fondsArray.push(ligne);
    this.appliquerValidationLigne(ligne);
    this.recalculerPourcentages();
  }

  retirer(i: number): void {
    if (this.fondsArray.length <= 1) return;
    this.fondsArray.removeAt(i);
    // Pourcentages recalculés (un seul fonds restant : 100 %).
    this.recalculerPourcentages();
  }

  isInvalid(ligne: FormGroup, champ: string): boolean {
    const c = ligne.get(champ);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  /** Lignes enregistrées dans plusieurs devises (avant le mode total d'Achat unique). */
  static devisesDifferentes(lignes: { devise_originale?: string | null }[]): boolean {
    return new Set(lignes.map(l => l.devise_originale || '').filter(Boolean)).size > 1;
  }

  static creerLigne(data: {
    devise_originale?: string;
    devise_autre_precision?: string;
    prix_devise_originale?: number | null;
    prix_cad?: number | null;
    fonds_budgetaire?: string;
    pourcentage?: number | null;
  } = {}): FormGroup {
    const devise = data.devise_originale ?? '';
    return new FormGroup({
      devise_originale:       new FormControl(devise, Validators.required),
      devise_autre_precision: new FormControl(
        data.devise_autre_precision ?? '',
        devise === 'Autre' ? [Validators.required, Validators.maxLength(100)] : []
      ),
      prix_devise_originale:  new FormControl(data.prix_devise_originale ?? null, [Validators.required, Validators.min(0.01)]),
      prix_cad:               new FormControl(data.prix_cad ?? null, [Validators.required, Validators.min(0.01)]),
      fonds_budgetaire:       new FormControl(data.fonds_budgetaire ?? '', [
        Validators.required, Validators.maxLength(200), Validators.pattern('^[A-Za-z]{2,4}-\\d{2,}$')
      ]),
      pourcentage: new FormControl(data.pourcentage === undefined ? 100 : data.pourcentage, [
        Validators.required, ...FondsRepartitionComponent.validateursPourcentage
      ]),
    });
  }
}
