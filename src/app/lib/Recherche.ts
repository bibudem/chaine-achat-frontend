/**
 * Recherche textuelle tolérante (même règle que le backend, util/recherche.js) :
 * insensible à la casse, aux accents (précomposés « é » ou décomposés « e + ◌́ ») et au type
 * d'apostrophe (’ ‘ ʼ ` ´ → '). Les fiches migrées contiennent souvent ces variantes.
 */
export function normaliserRecherche(texte: unknown): string {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’‛ʼ`´′]/g, "'")
    .toLowerCase();
}

/** Vrai si `texte` contient `terme`, après normalisation des deux côtés. */
export function contientRecherche(texte: unknown, terme: string): boolean {
  return normaliserRecherche(texte).includes(normaliserRecherche(terme));
}
