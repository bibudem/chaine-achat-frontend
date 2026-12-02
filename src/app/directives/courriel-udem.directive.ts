import { Directive, ElementRef, HostListener, Optional, Self } from '@angular/core';
import { NgControl } from '@angular/forms';
import { DOMAINE_UDEM, completerCourrielsUdem } from '../lib/ValidateurCourriels';

/**
 * Champs courriel « à aviser » : @umontreal.ca est ajouté dans le champ pendant la saisie,
 * sélectionné, pour qu'il suffise de taper prenom.nom.
 * - Continuer à taper remplace la sélection ; Tab, Entrée, flèche droite ou quitter le champ la gardent.
 * - Retour arrière l'efface (pour saisir un sous-domaine, ex. @bib.umontreal.ca).
 * - Saisie en minuscules, sans espaces ; plusieurs adresses séparées par « ; ».
 * La validation reste celle du formulaire (courrielUdem / courrielsUdem).
 *
 * Utilisation : <input appCourrielUdem formControlName="…">
 */
@Directive({ selector: 'input[appCourrielUdem]' })
export class CourrielUdemDirective {
  constructor(private el: ElementRef<HTMLInputElement>, @Optional() @Self() private ngControl: NgControl | null) {
    const input = el.nativeElement;
    // type="email" ne permet pas de sélectionner une partie du texte : champ texte, clavier courriel.
    if (input.type === 'email') { input.type = 'text'; input.setAttribute('inputmode', 'email'); }
    input.setAttribute('autocomplete', 'off');
    if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', 'prenom.nom');
  }

  /** Partie du domaine à ajouter à l'adresse en cours de saisie (après le dernier séparateur). */
  private suffixe(valeur: string): string {
    const p = valeur.split(/[,;]/).pop()!.trimStart();
    if (!p || /\s/.test(p)) return '';
    if (!p.includes('@')) return `@${DOMAINE_UDEM}`;
    const domaine = p.slice(p.indexOf('@') + 1);
    return DOMAINE_UDEM.startsWith(domaine) && domaine !== DOMAINE_UDEM ? DOMAINE_UDEM.slice(domaine.length) : '';
  }

  @HostListener('input', ['$event'])
  surSaisie(e: Event): void {
    const ie = e as InputEvent;
    // Ajout de caractères seulement (pas l'effacement), hors composition (accents, mobile).
    if (ie.isComposing || !(ie.inputType || '').startsWith('insert')) return;
    const input = this.el.nativeElement;
    if (input.selectionStart !== input.value.length || input.selectionEnd !== input.value.length) return;
    const v = input.value.toLowerCase().replace(/\s/g, '');
    const ajout = this.suffixe(v);
    if (v === input.value && !ajout) return;
    input.value = v + ajout;
    input.setSelectionRange(v.length, input.value.length);
    // Modèle mis à jour sans réécrire le champ, pour conserver la sélection.
    this.ngControl?.control?.setValue(input.value, { emitModelToViewChange: false });
  }

  @HostListener('keydown', ['$event'])
  surTouche(e: KeyboardEvent): void {
    const input = this.el.nativeElement;
    const domaineSelectionne = input.selectionEnd === input.value.length && input.selectionStart! < input.selectionEnd!;
    if (domaineSelectionne && (e.key === 'ArrowRight' || e.key === 'End' || e.key === 'Enter')) {
      if (e.key !== 'Enter') e.preventDefault();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  @HostListener('blur')
  surSortie(): void {
    const input = this.el.nativeElement;
    const complete = completerCourrielsUdem(input.value.toLowerCase());
    if (complete === input.value) return;
    input.value = complete;
    if (this.ngControl?.control) {
      this.ngControl.control.setValue(complete);
      this.ngControl.control.markAsDirty();
    } else {
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}
