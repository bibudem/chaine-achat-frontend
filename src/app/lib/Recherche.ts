/** Recherche insensible à la casse, aux accents et au type d'apostrophe (même règle que
 *  le backend, util/recherche.js). */
export function normaliserRecherche(texte: unknown): string {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[‘’‛ʼ`´′]/g, "'")
    .toLowerCase();
}

/** Vrai si `texte` contient `terme`, après normalisation des deux côtés. */
export function contientRecherche(texte: unknown, terme: string): boolean {
  return normaliserRecherche(texte).includes(normaliserRecherche(terme));
}
