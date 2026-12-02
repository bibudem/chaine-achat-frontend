import { Component, OnInit, OnDestroy } from '@angular/core';
import { DialogService, DialogConfig } from '../../services/dialog.service';
import { Subscription } from 'rxjs';

/** Durée d'affichage d'un message de succès avant fermeture automatique (ms) : 2,5 s, plus
 *  pour un message long (≈ 60 ms par caractère au-delà), au plus 6 s. */
const DUREE_SUCCES_MIN = 2500;
const DUREE_SUCCES_MAX = 6000;

@Component({
  selector: 'app-dialog',
  templateUrl: './dialog.component.html',
  styleUrls: ['./dialog.component.css']
})
export class DialogComponent implements OnInit, OnDestroy {
  isVisible = false;
  config: DialogConfig | null = null;
  /** Durée de la barre de progression (fermeture automatique d'un succès). */
  dureeSucces = DUREE_SUCCES_MIN;
  private subscription?: Subscription;
  private minuterie?: ReturnType<typeof setTimeout>;

  constructor(private dialogService: DialogService) {}

  /** Succès : se ferme seul (sans bouton OK) ; erreurs, avertissements, infos et
   *  confirmations gardent leur bouton. */
  get fermetureAuto(): boolean { return this.config?.type === 'success'; }

  ngOnInit(): void {
    this.subscription = this.dialogService.dialog$.subscribe((config) => {
      this.config = config;
      this.show();
      if (this.fermetureAuto) {
        const n = (config.message || '').length;
        this.dureeSucces = Math.min(DUREE_SUCCES_MAX, Math.max(DUREE_SUCCES_MIN, n * 60));
        this.minuterie = setTimeout(() => this.onConfirm(), this.dureeSucces);
      }
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    clearTimeout(this.minuterie);
  }

  show(): void {
    this.isVisible = true;
    document.body.classList.add('modal-open');
  }

  hide(): void {
    clearTimeout(this.minuterie);
    this.isVisible = false;
    document.body.classList.remove('modal-open');
  }

  // hide() avant emitResult() : emitResult affiche aussitôt la boîte suivante en file,
  // qui ne doit pas être masquée juste après.
  onConfirm(): void {
    this.hide();
    this.dialogService.emitResult(true);
  }

  onCancel(): void {
    this.hide();
    this.dialogService.emitResult(false);
  }
}
