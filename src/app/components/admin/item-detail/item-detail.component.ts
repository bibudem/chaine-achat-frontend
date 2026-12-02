import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Item, ItemFormulaireService, ApiResponse } from '../../../services/items-formulaire.service';
import { DialogService } from '../../../services/dialog.service';
import { Location } from '@angular/common';
import { AuthService } from '../../../services/auth.service';
import { Courriel, CourrielsService, STATUTS_COURRIEL, libelleTypeCourriel } from '../../../services/courriels.service';
import { formulaireTypeLabel, FORMATS } from '../../../lib/ListeChoixOptions';
import { ouvrirFenetreImpression, ecrireImpressionBordereau, RangeeImpression } from '../../../lib/PrintBordereau';

@Component({
  selector: 'app-item-detail',
  templateUrl: './item-detail.component.html',
  styleUrls: ['./item-detail.component.css']
})
export class ItemDetailComponent implements OnInit {
  /** Libellé court d'affichage pour un type de formulaire. */
  readonly formulaireTypeLabel = formulaireTypeLabel;

  item: Item | null = null;
  itemId: number | null = null;
  loading = false;

  /** Courriels envoyés pour cette demande (Admin, SuperAdmin) — voir Registres → Courriels. */
  courriels: Courriel[] = [];
  readonly libelleTypeCourriel = libelleTypeCourriel;
  readonly statutsCourriel = STATUTS_COURRIEL;

  suppression = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private itemService: ItemFormulaireService,
    private dialogService: DialogService,
    private location: Location,
    public authService: AuthService,
    private courrielsService: CourrielsService
  ) {}

  ngOnInit(): void {
    this.itemId = Number(this.route.snapshot.paramMap.get('id'));
    if (this.itemId) this.loadItem();
    if (this.itemId && this.authService.isAdmin) {
      this.courrielsService.parItem(this.itemId).subscribe({
        next: res => this.courriels = res.data || [],
        error: () => this.courriels = []
      });
    }
  }

  formatDateCourriel(d: string): string {
    return new Date(d).toLocaleString('fr-CA', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  loadItem(): void {
    if (!this.itemId) return;
    this.loading = true;
    this.itemService.consulter(this.itemId).subscribe({
      next: (response: ApiResponse<Item>) => {
        if (response.success && response.data) {
          this.item = response.data;
        } else {
          this.dialogService.showError(response.error || "Impossible de charger l'item");
        }
        this.loading = false;
      },
      error: () => {
        this.dialogService.showError('Erreur lors du chargement');
        this.loading = false;
      }
    });
  }

  /** Bouton « TechDoc Tri » (étape du tri d'une suggestion d'achat, en lecture seule sur la
   *  page de décision) : Admin, TDM et TechDoc, et seulement pour une suggestion d'achat (seul
   *  type concerné par le tri — même règle qu'isSuggestionAchat() dans item-formulaire). */
  get peutVoirTri(): boolean {
    return (this.authService.isAdmin || this.authService.isTdm || this.authService.isTechDoc)
        && this.item?.formulaire_type === "Suggestion d'achat - Usager";
  }

  /** Suppression de l'item (Admin) — déplacée de la colonne Actions de Rechercher vers les
   *  actions de la fiche ; retour à Rechercher une fois supprimé. */
  async supprimerItem(): Promise<void> {
    if (!this.itemId) return;
    const ok = await this.dialogService.confirm('Êtes-vous sûr de vouloir supprimer cet item ?', 'Confirmer');
    if (!ok) return;
    this.suppression = true;
    this.itemService.delete(this.itemId).subscribe({
      next: () => {
        this.suppression = false;
        this.dialogService.showSuccess('Item supprimé avec succès.');
        this.router.navigate(['/items']);
      },
      error: () => {
        this.suppression = false;
        this.dialogService.showError('Erreur lors de la suppression de l\'item.');
      }
    });
  }

  onEdit(): void   { this.router.navigate(['/items', this.itemId]); }
  onReturn(): void { this.location.back(); }

  /* ── Helpers visuels ── */

  /** Statut Bibliothèque : gris tant que la demande est encore en traitement en
   *  bibliothèque (l'équipe ACQ ne devrait pas la modifier), vert une fois réellement
   *  soumise aux ACQ — même règle que items-list.component.ts. */
  getStatutBadgeClass(statut: string | undefined): string {
    return statut === 'Soumettre aux ACQ' ? 'badge badge-statut-bib--soumis' : 'badge badge-statut-bib--saisie';
  }

  /** "Soumettre aux ACQ" (valeur stockée) s'affiche "Soumis aux ACQ". */
  getStatutBiblioLabel(statut: string | undefined | null): string {
    return statut === 'Soumettre aux ACQ' ? 'Soumis aux ACQ' : this.val(statut);
  }

  getTypeBadgeClass(type: string | undefined): string {
    const base = 'badge itd-badge-lg w-100 text-start';
    switch (type) {
      case 'Modification et CCOL': return `${base} badge-type--ccol`;
      case 'Nouvel abonnement':    return `${base} badge-type--abo`;
      case 'Nouvel achat unique':  return `${base} badge-type--achat`;
      case 'PEB Tipasa numérique': return `${base} badge-type--peb`;
      case 'Requête ACQ Accessibilité': return `${base} badge-type--acq`;
case "Suggestion d'achat - Usager": return `${base} badge-type--suggest`;
      default:                     return `${base} badge-type--autre`;
    }
  }

  getPrioriteBadgeClass(priorite: string | undefined): string {
    if (!priorite) return 'badge bg-light text-dark';
    if (priorite.toLowerCase().includes('urgent'))      return 'badge bg-danger';
    if (priorite.toLowerCase().includes('prioritaire')) return 'badge bg-warning text-dark';
    return 'badge bg-light text-dark';
  }

  /** Vrai seulement pour une adresse web : la source d'information peut aussi être du texte libre. */
  estUrl(v: unknown): boolean { return typeof v === 'string' && /^https?:\/\//i.test(v.trim()); }

  val(v: any): string {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
    return String(v);
  }

  isElectronique(): boolean {
    return this.item?.format_support === FORMATS.electronique;
  }

  hasFinancialData(): boolean {
    return !!(this.item?.prix_cad || this.item?.devise_originale ||
              this.item?.nombre_titres_inclus || this.item?.periode_couverte);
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

  /** Vrai si le formulaire_type a des champs spécifiques à afficher */
  hasSpecificData(): boolean {
    const types = [
      'Modification et CCOL', 'Nouvel abonnement', 'Nouvel achat unique',
      'PEB Tipasa numérique', 'Requête ACQ Accessibilité', "Suggestion d'achat - Usager"
    ];
    return types.includes(this.item?.formulaire_type ?? '');
  }

  // ═══════════════════════════════════════════════════════════
  // IMPRESSION DE LA FICHE — mécanisme partagé avec StatutDecisionComponent,
  // voir lib/PrintBordereau.ts. Fiche en lecture seule : tout vient directement
  // de this.item (pas de formulaire live à refléter).
  // ═══════════════════════════════════════════════════════════
  imprimerFiche(): void {
    if (!this.item) return;

    const fenetre = ouvrirFenetreImpression();
    if (!fenetre) {
      this.dialogService.showError("Impossible d'ouvrir la fenêtre d'impression : vérifiez que les fenêtres popup sont autorisées pour ce site.");
      return;
    }

    const i = this.item as any;
    const bordereauConcerne = i.formulaire_type === 'Nouvel achat unique'
      || (i.formulaire_type ?? '').includes('Suggestion');

    const rangeesSupplementaires: RangeeImpression[] = [
      ...(i.statut_acq ? [{ label: 'ACQ — Statut de la demande', value: i.statut_acq }] : []),
      ...(i.suivi_acq ? [{ label: 'ACQ — Suivi de la demande',  value: i.suivi_acq }] : []),
      ...(i.note_acq ? [{ label: 'ACQ — Note / Commentaire', value: i.note_acq }] : []),
      ...(i.creation_notice_dtdm != null
        ? [{ label: 'ACQ — Création de notice TDM', value: i.creation_notice_dtdm ? 'Oui' : 'Non' }]
        : []),
      ...(bordereauConcerne && i.bordereau_imprime ? [{ label: 'ACQ — Bordereau imprimé', value: i.bordereau_imprime }] : []),
      ...(i.note_dtdm ? [{ label: 'TDM — Numéro OCLC', value: i.note_dtdm }] : []),
      ...(i.note_interne_dtdm ? [{ label: 'TDM — Note interne', value: i.note_interne_dtdm }] : []),
      ...(i.catalogue ? [{ label: 'TDM — Suivi Catalogage', value: i.catalogue }] : []),
    ];

    ecrireImpressionBordereau(fenetre, this.item, rangeesSupplementaires, this.itemId);
  }
}