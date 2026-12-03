import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { Subscription, merge } from 'rxjs';
import { ConfigService, TauxRates } from '../../../services/config.service';
import { ListeChoixOptions } from '../../../lib/ListeChoixOptions';
import { convertirPrixCad, estDeviseConvertible } from '../../../lib/ConversionDevise';

/**
 * Rangée « Prix » d'Informations financières (Nouvel achat unique) : Quantité, Devise, Prix
 * unitaire en devise originale, puis Prix total (quantité × prix unitaire) et Prix total en
 * CAD (conversion, ou saisi si la devise n'a pas de taux, ex. « Autre »), calculés.
 * Les fonds se partagent ensuite ce total (FondsRepartitionComponent, mode total).
 *
 * Contrôles attendus dans le formulaire : quantite, devise_originale, devise_autre_precision,
 * prix_unitaire_devise, prix_devise_originale (total), prix_cad (total). Les validateurs
 * restent gérés par le formulaire parent (obligatoires selon le statut).
 */
@Component({
  selector: 'app-prix-quantite',
  templateUrl: './prix-quantite.component.html',
  styleUrls: ['./prix-quantite.component.css']
})
export class PrixQuantiteComponent implements OnInit, OnDestroy {
  @Input() form!: FormGroup;
  @Input() submitted = false;
  @Input() exigeTousLesChamps = true;
  /** Demande enregistrée avec des fonds en plusieurs devises : une seule est maintenant utilisée. */
  @Input() devisesMultiples = false;

  devises = new ListeChoixOptions().devisesOptions;
  private tauxRates: TauxRates = { CAD: 1, USD: 1.368 };
  private abonnements = new Subscription();

  constructor(private configService: ConfigService) {}

  ngOnInit(): void {
    this.abonnements.add(this.configService.getTauxRates().subscribe(rates => {
      this.tauxRates = rates;
      this.convertirTotal();
    }));
    this.abonnements.add(merge(
      this.form.get('quantite')!.valueChanges,
      this.form.get('prix_unitaire_devise')!.valueChanges,
    ).subscribe(() => this.calculerTotal()));
    this.abonnements.add(this.form.get('devise_originale')!.valueChanges.subscribe(() => {
      // Devise sans taux : le prix total en CAD se saisit, l'ancienne conversion ne vaut plus.
      if (!this.deviseConvertible) this.form.get('prix_cad')!.setValue(null);
      this.convertirTotal();
    }));
  }

  ngOnDestroy(): void { this.abonnements.unsubscribe(); }

  get deviseConvertible(): boolean {
    return estDeviseConvertible(this.form.get('devise_originale')?.value, this.tauxRates);
  }

  /** Prix total = quantité × prix unitaire. Sans prix unitaire (ancienne demande), le total
   *  enregistré est conservé. */
  private calculerTotal(): void {
    const q  = Number(this.form.get('quantite')?.value);
    const pu = Number(this.form.get('prix_unitaire_devise')?.value);
    if (!(pu > 0)) return;
    const total = q > 0 ? Math.round(q * pu * 100) / 100 : null;
    this.form.get('prix_devise_originale')!.setValue(total);
    this.convertirTotal();
  }

  private convertirTotal(): void {
    const cad = convertirPrixCad(this.form.get('prix_devise_originale')?.value, this.form.get('devise_originale')?.value, this.tauxRates);
    if (cad != null) this.form.get('prix_cad')!.setValue(cad);
  }

  isInvalid(champ: string): boolean {
    const c = this.form.get(champ);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  /** Demande chargée sans prix unitaire (enregistrée avant ce champ) : prix unitaire proposé
   *  = total ÷ quantité, sans recalculer le total enregistré. */
  static completerPrixUnitaire(form: FormGroup): void {
    const pu = form.get('prix_unitaire_devise');
    const total = Number(form.get('prix_devise_originale')?.value);
    const q = Number(form.get('quantite')?.value) || 1;
    if (pu && !pu.value && total > 0) pu.setValue(Math.round(total / q * 100) / 100, { emitEvent: false });
  }
}
