// liste-choix-options.ts

// Libellés d'affichage courts pour le type de formulaire — la valeur stockée en BD
// (formulaire_type, utilisée pour toutes les comparaisons/filtres) ne change pas, seul ce
// qui est montré à l'écran est raccourci, pour rester cohérent avec les titres de
// UsagerHomeComponent.formulaires (accueil usager).
export const FORMULAIRE_TYPE_LABELS: Record<string, string> = {
  'PEB Tipasa numérique':      'PEB numérique',
  'Requête ACQ Accessibilité': 'Accessibilité',
};

// Statut de la demande côté bibliothèque (menu « Statut de la demande » des formulaires).
// `valeur` = texte stocké en BD et comparé tel quel par le backend (ex. 'Saisie en cours -
// En attente') : ne pas le modifier. `libelle` = affichage, séparateur uniformisé en
// demi-cadratin (« – »).
export const STATUTS_BIBLIOTHEQUE_VALEURS: readonly string[] = [
  'Saisie en cours - En attente',
  'Saisie en cours – À valider ou compléter',
  'Saisie en cours – Annuler',
  'Saisie en cours - Publication à paraître',
  'À autoriser en bibliothèque',
  'Soumettre aux ACQ',
];

export const STATUTS_BIBLIOTHEQUE: readonly { valeur: string; libelle: string }[] =
  STATUTS_BIBLIOTHEQUE_VALEURS.map(valeur => ({ valeur, libelle: valeur.replace(/ - /g, ' – ') }));

/** Suivi de la demande (ACQ) : tous les types sauf la Requête ACQ Accessibilité. */
export const SUIVIS_ACQ_GENERAL: readonly string[] = [
  'En attente de traitement',
  'Commande créée',
  'Abonnement modifié / annulé',
  'Ressource électronique activée',
  'Demande annulée (non traitée)',
  'Demande reportée (budget atteint)',
  'Envoi en bibliothèque sans catalogage',
  'MONOS : saisie en cours',
];

/** Suivi de la demande (ACQ) de la Requête ACQ Accessibilité. */
export const SUIVIS_ACQ_ACCESSIBILITE: readonly string[] = [
  'En attente de traitement',
  'Version numérique gratuite : courriel envoyé à l\'éditeur',
  'Version numérique gratuite : PDF ou URL privé transmis à Accessibilité',
  'Achat : Commande créée',
  'Achat : Ressource électronique activée (Sofia)',
  'Achat : Document papier transmis à Accessibilité (sans catalogage)',
  'Demande annulée (non traitée)',
];

/** Suivis « ressource activée » : la personne à aviser lors de l'activation est cochée. */
export const SUIVIS_RESSOURCE_ACTIVEE: readonly string[] = [
  'Ressource électronique activée',
  'Achat : Ressource électronique activée (Sofia)',
];

/** Menu « Suivi de la demande » selon le type. Un ancien suivi hors liste reste proposé. */
export function suivisAcqPourType(formulaireType: string | null | undefined, actuel?: string | null): string[] {
  const base = formulaireType === 'Requête ACQ Accessibilité' ? SUIVIS_ACQ_ACCESSIBILITE : SUIVIS_ACQ_GENERAL;
  return actuel && !base.includes(actuel) ? [...base, actuel] : base as string[];
}

/** Clé de comparaison : sans accents, tirets unifiés, espaces réduits, minuscules. */
function cleStatut(v: string): string {
  return v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Valeur exacte du menu pour un statut écrit autrement (« - A valider » au lieu de « – À valider »).
 *  Valeur inconnue : rendue telle quelle. */
export function statutBibliothequeCanonique<T>(v: T): T | string {
  if (typeof v !== 'string' || !v) return v;
  const cle = cleStatut(v);
  return STATUTS_BIBLIOTHEQUE_VALEURS.find(s => cleStatut(s) === cle) ?? v;
}

// Statut par défaut d'une suggestion envoyée par la communauté UdeM (/suggestion-public) —
// même valeur imposée par le backend (ReponsesController.createSuggestionPublique). Propre à
// la suggestion d'achat : proposé seulement dans le formulaire de suggestion (complétion par
// l'équipe TechDoc) et dans la fiche d'item admin, pas dans les 5 autres formulaires.
export const STATUT_SUGGESTION_RECUE = 'Suggestion d’achat reçue';

// Ferme une suggestion publique dont l'avis de tri est un refus, sans la soumettre aux ACQ.
export const STATUT_SUGGESTION_REFUSEE = 'Suggestion refusée';

// Raisons d'un refus au tri ; pour « Autre », le commentaire devient obligatoire.
// Mêmes valeurs côté backend : util/suggestions.js.
export const RAISON_REFUS_AUTRE = 'Autre';
export const RAISONS_REFUS_TRI: readonly string[] = [
  "Catégorie d'usagers : non admissible",
  "Document détenu à l'UdeM ou PBUQ",
  'Catégorie de document',
  RAISON_REFUS_AUTRE,
];

// Type de document choisi par l'usager dans la Suggestion d'achat (formulaire de référence du
// site des bibliothèques) — conservé tel quel (tbl_suggestion_achat.type_document), distinct de
// la Catégorie de document des ACQ, préremplie à partir de lui (voir categorieDepuisTypeDocument).
export const TYPES_DOCUMENT_SUGGESTION: readonly { valeur: string; cle: string }[] = [
  { valeur: 'Livre',                cle: 'form-suggestion.type-livre' },
  { valeur: 'Périodique',           cle: 'form-suggestion.type-periodique' },
  { valeur: 'Document audiovisuel', cle: 'form-suggestion.type-audiovisuel' },
  { valeur: 'Base de données',      cle: 'form-suggestion.type-base-donnees' },
  { valeur: 'Autre',                cle: 'form-suggestion.type-autre' },
];

/** Catégorie de document des ACQ correspondant au type choisi par l'usager ; null si aucune
 *  correspondance évidente (Document audiovisuel, Autre) — les ACQ la choisissent. */
export function categorieDepuisTypeDocument(type: string | null | undefined): string | null {
  const correspondances: Record<string, string> = {
    'Livre': 'Monographie', 'Périodique': 'Périodique', 'Base de données': 'Base de données',
  };
  return (type && correspondances[type]) || null;
}

/** Type de document d'une ancienne suggestion : avant la colonne dédiée, il était enregistré
 *  dans categorie_document. */
export function typeDocumentDeSuggestion(d: { type_document?: string | null; categorie_document?: string | null }): string {
  if (d.type_document) return d.type_document;
  return TYPES_DOCUMENT_SUGGESTION.some(t => t.valeur === d.categorie_document) ? (d.categorie_document as string) : '';
}

export const STATUTS_BIBLIOTHEQUE_SUGGESTION: readonly { valeur: string; libelle: string }[] = [
  { valeur: STATUT_SUGGESTION_RECUE, libelle: STATUT_SUGGESTION_RECUE },
  ...STATUTS_BIBLIOTHEQUE,
];

/** Menu de statut d'une suggestion dont l'avis de tri est un refus. */
export const STATUTS_BIBLIOTHEQUE_SUGGESTION_REFUS: readonly { valeur: string; libelle: string }[] = [
  ...STATUTS_BIBLIOTHEQUE_SUGGESTION,
  { valeur: STATUT_SUGGESTION_REFUSEE, libelle: STATUT_SUGGESTION_REFUSEE },
];

export function formulaireTypeLabel(value: string | undefined | null): string {
  if (!value) return '';
  return FORMULAIRE_TYPE_LABELS[value] || value;
}

// Icônes (Bootstrap Icons, sans le préfixe "bi ") par type de formulaire — mêmes icônes que
// UsagerHomeComponent.formulaires (accueil usager), source de vérité. Uniformise l'icône de
// chaque type sur toutes les interfaces admin (avant : 3 mappages divergents).
export const FORMULAIRE_TYPE_ICONS: Record<string, string> = {
  'Nouvel achat unique':        'bi-cart-plus',
  'Nouvel abonnement':          'bi-newspaper',
  'Modification et CCOL':       'bi-pencil-square',
  'PEB Tipasa numérique':       'bi-share',
  'Requête ACQ Accessibilité':  'bi-universal-access',
  "Suggestion d'achat - Usager": 'bi-lightbulb',
};

export function formulaireTypeIcon(value: string | undefined | null): string {
  if (!value) return 'bi-lightbulb';
  return FORMULAIRE_TYPE_ICONS[value] || 'bi-lightbulb';
}

/** Les 6 types de formulaire (valeurs stockées en BD), dans l'ordre officiel de l'accueil :
 *  Développement des collections, puis Acquisitions pour les usagers. Source unique de
 *  l'ordre des listes de choix « Type » (recherche, rapports, réponses, import, suivis…). */
export const FORMULAIRE_TYPES_ORDRE: readonly string[] = [
  'Nouvel achat unique', 'Nouvel abonnement', 'Modification et CCOL',
  'Requête ACQ Accessibilité', "Suggestion d'achat - Usager", 'PEB Tipasa numérique',
];

/** Description officielle de chaque type de formulaire (textes validés par les ACQ) —
 *  source unique pour l'accueil usager, le tableau de bord et les pages des formulaires
 *  (sous-titres i18n form-*.sous-titre, mêmes textes). Clé = valeur stockée en BD. */
export const FORMULAIRE_TYPE_DESCRIPTIONS: Record<string, string> = {
  'Nouvel achat unique':         "Demander l'achat de documents (sans frais annuels récurrents).",
  'Nouvel abonnement':           'Demander un nouvel abonnement (frais annuels récurrents).',
  'Modification et CCOL':        "Demander une modification à un abonnement actif ou l'achat d'un complément de collection (CCOL).",
  'Requête ACQ Accessibilité':   'Demander un document pour une personne en situation de handicap. Exclusif au Service Accessibilité.',
  "Suggestion d'achat - Usager": "Demander l'achat de documents ayant fait l'objet d'une suggestion d'achat sur le site des bibliothèques. Exclusif à l'équipe Suggestions d'achat.",
  'PEB Tipasa numérique':        "Demander l'achat de documents découlant de demandes de prêt entre bibliothèques. Exclusif à l'équipe du PEB.",
};

/** Clé de couleur d'un type de formulaire (charte d'accessibilité, variables --form-* de
 *  css_udem.css) — mêmes clés que les badges .badge-type--<clé>. */
const FORMULAIRE_TYPE_COULEURS: Record<string, string> = {
  'Nouvel achat unique':         'achat',
  'Nouvel abonnement':           'abo',
  'Modification et CCOL':        'ccol',
  'Requête ACQ Accessibilité':   'acq',
  "Suggestion d'achat - Usager": 'suggest',
  'PEB Tipasa numérique':        'peb',
};

export function formulaireTypeCouleur(value: string | undefined | null): string {
  return (value && FORMULAIRE_TYPE_COULEURS[value]) || 'autre';
}

/** Valeurs de « Type de traitement » (tbl_items.format_support). Les formulaires usager n'en
 *  proposent qu'une partie ; « Absent dans Mentor » est réservé aux ACQ. */
export const FORMATS = {
  imprime:      'Imprimé/support physique',
  electronique: 'Électronique',
  mixte:        'Imprimé et électronique',
  absentMentor: 'Absent dans Mentor',
} as const;

/** Toutes les valeurs, dans l'ordre des menus admin / décision ACQ. */
export const TYPES_TRAITEMENT: readonly string[] = [
  FORMATS.imprime, FORMATS.electronique, FORMATS.mixte, FORMATS.absentMentor,
];

/** Création de notice TDM par défaut : Oui sauf pour l'électronique (même règle que le backend,
 *  models/reponses.js). */
/** Modification et CCOL : la section Informations financières n'est obligatoire que pour un
 *  type de demande d'achat (« Achat de… », « Achat en vue d'un NABO ») — aucun montant à prévoir
 *  pour les autres (annulation, changement de titre…). Type pas encore choisi : obligatoire. */
export function financesRequisesPourPrecision(precision: string | null | undefined): boolean {
  const p = (precision ?? '').trim();
  return !p || /^achat\b/i.test(p);
}

/** PEB numérique : plateforme où le titre est offert, et seuil de prix propre à chacune. */
/** « À vérifier » : disponibilité pas encore confirmée — aucune question de prix associée. */
export const PLATEFORMES_PEB = { gobi: 'GOBI', libraires: 'Leslibraires.ca', aVerifier: 'À vérifier' } as const;
export const LISTE_PLATEFORMES_PEB: readonly string[] = [PLATEFORMES_PEB.gobi, PLATEFORMES_PEB.libraires, PLATEFORMES_PEB.aVerifier];

/** Bibliothèque des demandes PEB numérique (Configuration > Bibliothèques). */
export const BIBLIOTHEQUE_PEB = 'Prêt entre bibliothèques';

/** Fonds proposé par défaut pour une suggestion d'achat (formulaire admin de l'item). */
export const FONDS_SUGGESTION_DEFAUT = 'MO-094';

/** Page du formulaire de l'espace de dépôt (portail usager) pour un type de demande. */
const ROUTES_FORMULAIRE_USAGER: Record<string, string> = {
  'Nouvel achat unique':         '/usager/nouvel-achat',
  'Nouvel abonnement':           '/usager/nouvel-abonnement',
  'Modification et CCOL':        '/usager/modification-ccol',
  'PEB Tipasa numérique':        '/usager/peb-tipasa-numerique',
  'Requête ACQ Accessibilité':   '/usager/requete-accessibilite',
  "Suggestion d'achat - Usager": '/usager/suggestion-bib',
};
export function routeFormulaireUsager(type: string | null | undefined): string {
  return ROUTES_FORMULAIRE_USAGER[type ?? ''] ?? '/usager/demande';
}

/** Lien « nouvelle demande » d'un type (tableau de bord, menu Formulaires de l'en-tête) :
 *  Admin (canCreer) → nouvel item, type présélectionné (/items/nouveau?type=) ; autres
 *  profils → formulaire de ce type dans l'espace de dépôt. */
export interface LienNouveauFormulaire { route: string; params: Record<string, string> | null; titre: string; }
export function lienNouveauFormulaire(type: string, canCreer: boolean): LienNouveauFormulaire {
  return canCreer
    ? { route: '/items/nouveau', params: { type }, titre: 'Nouveau · ' + formulaireTypeLabel(type) }
    : { route: routeFormulaireUsager(type), params: null, titre: 'Nouvelle demande · ' + formulaireTypeLabel(type) };
}

export function creationNoticeParDefaut(format: string | null | undefined): boolean {
  return format !== FORMATS.electronique;
}

export class ListeChoixOptions {

  // Options pour la devise originale — toutes les devises disponibles dans WMS (voir
  // "Uniformisation champ Informations financières"), plus Autre (saisie libre du nom).
  devisesOptions: { label: string; code: string }[] = [
    { label: 'CAD — Dollar canadien',       code: 'CAD' },
    { label: 'USD — Dollar américain',      code: 'USD' },
    { label: 'EUR — Euro',                  code: 'EUR' },
    { label: 'GBP — Livre sterling',        code: 'GBP' },
    { label: 'CHF — Franc suisse',          code: 'CHF' },
    { label: 'AUD — Dollar australien',     code: 'AUD' },
    { label: 'JPY — Yen japonais',          code: 'JPY' },
    { label: 'NZD — Dollar néo-zélandais',  code: 'NZD' },
    { label: 'Autre',                       code: 'Autre' }
  ];



  // Options pour la priorité
  prioriteOptions = [
    { value: 'Urgent', label: 'Urgent' },
    { value: 'Prioritaire', label: 'Prioritaire' },
    { value: 'Régulier', label: 'Régulier' }
  ];

  // Options pour les projets spéciaux
  projetsSpeciauxOptions = [
    'Premiers peuples',
    'Collection bien-être',
    'Mini-école de santé',
    'Soutien à l\'Ukraine',
    'Transition vers le numérique',
    'Ne s\'applique pas'
  ];

  // Options pour la précision de demande
  precisionDemandeOptions = [
    'Achat de complément de collection (CCOL) pour abonnement (courant ou ancien)',
    'Achat de numéro de périodique hors abonnement',
    'Achat d\'archives de périodiques (web)',
    'Achat en vue d\'un NABO',
    'Annulation d\'abonnement',
    'Cesse de paraître',
    'Changement de support',
    'Changement de titre',
    'Création de notice pour abonnement courant',
    'Modification du nombre d\'utilisateurs',
  ];

  // Options pour la catégorie de document
  categorieDocumentOptions = [
    'Monographie',
    'Périodique',
    'Base de données',
    'Archives de périodiques',
    'Archives de monographies'
  ];

  // Sous-types pour le groupe Monographie
  readonly sousTypesMonographie: string[] = [
    'Livre',
    'Enregistrement sonore',
    'Film',
    'Matériel didactique',
    'Partition de musique',
    'Zine',
    'Carte et données géospatiales',
    'Autres (microfilm, etc.)',
    'Ne s\'applique pas'
  ];

  // Nouvel abonnement : mêmes sous-types + « Série » (suivi continu d'une série).
  readonly typesMonographieAbonnement: string[] = [...this.sousTypesMonographie, 'Série'];

  // Requête ACQ Accessibilité : liste volontairement restreinte (voir spec Accessibilité) —
  // pas de Zine/Autres/Ne s'applique pas, et ajoute CD-Rom/DVD-Rom.
  readonly typesMonographieAccessibilite: string[] = [
    'Livre', 'CD-Rom/DVD-Rom', 'Enregistrement sonore', 'Film',
    'Matériel didactique', 'Partition de musique', 'Carte et données géospatiales'
  ];

  // Options pour la catégorie d'usager
  usagerCategorieOptions = [
    'Étudiant-e 3e cycle',
    'Professeur-e',
    'Chargé-e de cours',
    'Professeur-e retraité'
  ];

  // Options pour le statut DIRCOL ACQ
  dircolAcqStatutOptions = [
    'En attente',
    'En traitement',
    'Complétée',
    'Demande Annulée',
    'Budget atteint'
  ];

  // Options pour le suivi DIRCOL ACQ
  dircolAcqSuiviOptions = [...SUIVIS_ACQ_GENERAL];

  // Filtres Suivi ACQ : valeurs de tous les types
  readonly tousSuivisAcqOptions: string[] = [
    ...SUIVIS_ACQ_GENERAL,
    ...SUIVIS_ACQ_ACCESSIBILITE.filter(s => !SUIVIS_ACQ_GENERAL.includes(s)),
  ];

  // Options pour le statut accessibilité
  accessibiliteStatutOptions = [
    'Saisie en cours à Accessibilité',
    'Soumis aux ACQ : Formulaire complété et prêt à être transmis aux Acquisitions.'
  ];

  // Type de traitement (format_support) — menus du formulaire admin et de la décision ACQ
  typeTraitementOptions = TYPES_TRAITEMENT;

  // Options pour la notice DTDM
  noticeDTDMOptions = [
    'Non',
    'Oui'
  ];

  // Options pour le type de formulaire (value = valeur DB, label = affichage UI)
  // Ordre et libellés officiels (FORMULAIRE_TYPES_ORDRE, formulaireTypeLabel).
  formulaireTypeOptions = FORMULAIRE_TYPES_ORDRE.map(value => ({ value, label: formulaireTypeLabel(value) }));

  listProgramme = [
    { id: 1, name: "EBA - Achat sectoriel (Add On)" },
    { id: 2, name: "BCI" },
    { id: 3, name: "EBA" },
    { id: 4, name: "Donnée non disponible" }
  ];

  listBibliotheques = [
    { id: 1, name: "Aménagement" },
    { id: 2, name: "BLSH" },
    { id: 3, name: "BSLH" },
    { id: 4, name: "Kinésiologie" },
    { id: 5, name: "Médecine vétérinaire" },
    { id: 6, name: "Santé" },
    { id: 7, name: "Sciences" },
    { id: 7, name: "Non applicable" }
  ];

  listSecteurs = [
    { id: 1, name: "LSH" },
    { id: 2, name: "Sciences & Santé" },
    { id: 3, name: "TGDAMLD" },
    { id: 4, name: "Donnée non disponible" }
  ];


  listeAcces = [
    {id: 1, name: 'Oui'},
    {id: 2, name: 'Non'},
    {id: 3, name: 'Hybride'},
  ];

  essentiel = [
    {id: 1, name: 'Oui'},
    {id: 2, name: 'Non'}
  ];

  listeFonds = [
    {id: 1, name: 'MO 002'},
    {id: 2, name: 'MO 012'},
    {id: 3, name: 'MO 030'},
    {id: 4, name: 'MO 032'},
    {id: 5, name: 'MO 051'},
    {id: 6, name: 'MO 071'},
    {id: 7, name: 'MO 032'},
    {id: 8, name: 'MO 033'},
    {id: 9, name: 'MO 035'},
    {id: 10, name: 'Non disponible'}
  ];

  listeLangue = [
    {id: 1, name: 'Français'},
    {id: 2, name: 'Anglais'},
    {id: 3, name: 'Espagnol'},
    {id: 4, name: 'Autres'}
  ];

  listeNbrUsager = [
    {id: 1, name: '1'},
    {id: 2, name: '2'},
    {id: 3, name: '3'},
    {id: 4, name: '4'},
    {id: 5, name: '5'},
    {id: 6, name: 'illimités'}
  ];
}