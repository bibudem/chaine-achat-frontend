/**
 * Colonnes du tableau de Rechercher (items-list) : identifiant, libellé (i18n), colonne de
 * tri côté serveur et poids de largeur. Chaque personne choisit l'ordre et les colonnes
 * affichées (préférence liée au compte, voir PreferencesService) ; « Actions » reste
 * toujours affichée, en dernier. Les largeurs sont proportionnelles aux poids des colonnes
 * affichées (total 100 %).
 */
export type ColonneId =
  'id' | 'titre' | 'type' | 'priorite' | 'isbn' | 'bib' | 'fonds' | 'demandeur' |
  'statut-bib' | 'statut-acq' | 'suivi' | 'oclc' | 'catalogue' | 'date';

export interface ColonneDef {
  id: ColonneId;
  /** Clé i18n de l'en-tête. */
  libelle: string;
  /** Libellé quand la colonne n'est pas sous l'en-tête groupé « TDM » (OCLC, Suivi catalogage). */
  libelleLong?: string;
  /** Colonne de tri (controllers/items.js, SORT_COLS). */
  tri?: string;
  poids: number;
}

export const COLONNES: ColonneDef[] = [
  { id: 'id',         libelle: 'items.col-id',          tri: 'item_id',             poids: 4 },
  { id: 'titre',      libelle: 'items.col-titre',       tri: 'titre_document',      poids: 13 },
  { id: 'type',       libelle: 'items.col-type',        tri: 'formulaire_type',     poids: 7 },
  { id: 'priorite',   libelle: 'items.col-priorite',    tri: 'priorite_demande',    poids: 6 },
  { id: 'isbn',       libelle: 'items.col-isbn',        tri: 'isbn_issn',           poids: 7 },
  { id: 'bib',        libelle: 'items.col-bib',         tri: 'bibliotheque',        poids: 7 },
  { id: 'fonds',      libelle: 'items.col-fonds',       tri: 'fonds_budgetaire',    poids: 6 },
  { id: 'demandeur',  libelle: 'items.col-demandeur',   tri: 'demandeur',           poids: 8 },
  { id: 'statut-bib', libelle: 'items.col-statut-bib',  tri: 'statut_bibliotheque', poids: 8 },
  { id: 'statut-acq', libelle: 'items.col-statut-acq',  tri: 'statut_acq',          poids: 7 },
  { id: 'suivi',      libelle: 'items.col-suivi',       tri: 'suivi_acq',           poids: 9 },
  { id: 'oclc',       libelle: 'items.col-tdm-oclc',       libelleLong: 'item-formulaire.note-dtdm',   tri: 'note_dtdm', poids: 7 },
  { id: 'catalogue',  libelle: 'items.col-tdm-catalogage', libelleLong: 'items.col-tdm-catalogage-long', tri: 'catalogue', poids: 8 },
  { id: 'date',       libelle: 'items.col-date',        tri: 'date_modification',   poids: 9 },
];

/** Poids de la colonne Actions (toujours affichée) selon le nombre d'icônes. */
export const POIDS_ACTIONS_ADMIN = 8;
export const POIDS_ACTIONS_REDUIT = 5;

/** Choix enregistré : ordre complet des colonnes et colonnes masquées. */
export interface ChoixColonnes {
  ordre: ColonneId[];
  masquees: ColonneId[];
}

/** Colonnes par défaut : l'Admin sans les colonnes TDM ; le profil TDM sans Statut biblio. */
export function choixParDefaut(tdm: boolean): ChoixColonnes {
  return {
    ordre: COLONNES.map(c => c.id),
    masquees: tdm ? ['statut-bib'] : ['oclc', 'catalogue'],
  };
}

/** Choix relu (préférence, favori) : identifiants inconnus écartés, colonnes ajoutées depuis
 *  placées à leur rang par défaut et masquées selon le profil. */
export function normaliserChoix(v: Partial<ChoixColonnes> | null | undefined, tdm: boolean): ChoixColonnes {
  const defaut = choixParDefaut(tdm);
  if (!v || !Array.isArray(v.ordre)) return defaut;
  const connus = new Set<ColonneId>(COLONNES.map(c => c.id));
  const ordre = v.ordre.filter((id): id is ColonneId => connus.has(id as ColonneId));
  const nouvelles = defaut.ordre.filter(id => !ordre.includes(id));
  for (const id of nouvelles) ordre.splice(Math.min(defaut.ordre.indexOf(id), ordre.length), 0, id);
  const masquees = (Array.isArray(v.masquees) ? v.masquees : []).filter(id => connus.has(id));
  masquees.push(...nouvelles.filter(id => defaut.masquees.includes(id)));
  return { ordre, masquees: [...new Set(masquees)] };
}
