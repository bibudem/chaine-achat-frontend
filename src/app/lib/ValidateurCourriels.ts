import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Même expression que Validators.email d'Angular. */
const COURRIEL_REGEX =
  /^(?=.{1,254}$)(?=.{1,64}@)[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** Domaine des adresses de l'UdeM, ajouté aux adresses saisies sans domaine. */
export const DOMAINE_UDEM = 'umontreal.ca';

/** @umontreal.ca ou un sous-domaine (ex. @bib.umontreal.ca). */
const DOMAINE_UDEM_REGEX = /@([a-z0-9-]+\.)*umontreal\.ca$/i;

/** Découpe une saisie « a@x.ca; b@y.ca » en adresses (vides ignorées). */
export function separerCourriels(valeur: string | null | undefined): string[] {
  return (valeur ?? '').split(';').map(c => c.trim()).filter(c => c.length > 0);
}

/** Erreur « email » aussi pour un autre domaine : les gabarits affichent le message sur cette erreur. */
function verifierUdem(adresses: string[]): ValidationErrors | null {
  if (!adresses.every(c => COURRIEL_REGEX.test(c))) return { email: true };
  if (!adresses.every(c => DOMAINE_UDEM_REGEX.test(c))) return { email: true, domaineUdem: true };
  return null;
}

/** Une ou plusieurs adresses UdeM séparées par « ; » (champs « à aviser »). Vide = valide. */
export function courrielsUdem(control: AbstractControl): ValidationErrors | null {
  return verifierUdem(separerCourriels(control.value));
}

/** Une seule adresse UdeM (ex. Usager à aviser – Réservation). Vide = valide. */
export function courrielUdem(control: AbstractControl): ValidationErrors | null {
  const v = (control.value ?? '').toString().trim();
  if (!v) return null;
  return /[;,\s]/.test(v) ? { email: true } : verifierUdem([v]);
}

/**
 * Ajoute @umontreal.ca aux adresses saisies sans domaine (« jean » ou « jean@ »). Une adresse
 * complète est laissée telle quelle. Séparateur normalisé en « ; » (une virgule est convertie).
 */
export function completerCourrielsUdem(valeur: string | null | undefined): string {
  const v = (valeur ?? '').toString();
  if (!v.trim()) return v;
  return v.split(/[,;]/).map(seg => seg.trim()).filter(Boolean).map(t => {
    if (!t.includes('@')) return `${t}@${DOMAINE_UDEM}`;
    if (t.endsWith('@')) return `${t}${DOMAINE_UDEM}`;
    return t;
  }).join('; ');
}

/** Liste pour l'envoi (n8n / SMTP) : adresses séparées par des virgules. */
export function courrielsPourEnvoi(valeur: string | null | undefined): string {
  return separerCourriels(valeur).join(', ');
}
