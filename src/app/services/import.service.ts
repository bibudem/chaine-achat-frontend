import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

import * as XLSX from 'xlsx';
import { formulaireTypeLabel, FORMULAIRE_TYPE_DESCRIPTIONS, FORMULAIRE_TYPES_ORDRE, FORMATS } from '../lib/ListeChoixOptions';

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   TYPES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
export type FormType =
  | 'Nouvel achat unique'
  | 'Nouvel abonnement'
  | 'Modification et CCOL'
  | 'PEB Tipasa numérique'
  | 'Requête ACQ Accessibilité'
  | "Suggestion d'achat - Usager";

export interface ImportResult {
  success:  boolean;
  message:  string;
  /** Lignes traitées avec succès — créations ET mises à jour confondues. */
  inserted: number;
  /** Parmi `inserted`, celles qui ont mis à jour un item déjà existant (même formulaire_type
   *  + titre + ISBN/ISSN) au lieu d'en créer un doublon — voir controllers/import.js. */
  updated?: number;
  total:    number;
  errors:   Array<{ ligne: number; erreur: string }>;
  /** Identifiant du log d'import (tbl_import_logs.log_id) — permet de filtrer /items sur
   *  les items créés par CET import précis (bouton "Voir les items importés"). */
  logId?:   number | null;
}

export interface ColumnInfo {
  name:     string;
  required: boolean;
  example:  string;
  /** Libellé du formulaire, affiché sous le nom de colonne quand celui-ci n'est pas parlant. */
  label?:   string;
  /** Colonne obligatoire seulement dans certains cas (même règle que le formulaire « Nouveau »,
   *  vérifiée par controllers/import.js). Cellule vide permise dans l'aperçu. */
  condition?: string;
}

const LIBELLE_AVISER_DISPONIBLE = 'Bibliothèque : Personne à aviser lorsque le document est disponible';

// Conditions affichées sous le nom de colonne (voir controllers/import.js, validateRow).
const SAUF_BROUILLON   = 'Sauf statut « Saisie en cours »';
const SI_ACHAT_CCOL    = 'Si la précision est un achat, sauf statut « Saisie en cours »';
const SI_FONDS_SN      = 'Obligatoire pour un fonds SN-###';

export interface FormTypeInfo {
  type:        FormType;
  label:       string;
  icon:        string;
  description: string;
  columns:     ColumnInfo[];
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   FONDS PARTAGÉS
   Réservé à Nouvel achat unique / Nouvel abonnement / Modification et CCOL — voir
   controllers/import.js (buildFondsRepartition) et sql/items_fonds.sql. Pas de colonnes
   numérotées par fonds : fonds_budgetaire / prix_cad / devise_originale /
   prix_devise_originale (déjà des colonnes communes) acceptent plusieurs valeurs séparées
   par ";" dans la MÊME cellule, dans le même ordre pour chaque colonne (ex.
   fonds_budgetaire = "PE-034;PE-028", prix_cad = "20;15"). Pas de colonne pourcentage :
   il est calculé à partir de prix_cad, comme dans les formulaires web.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const FONDS_PARTAGES_COLUMNS: ColumnInfo[] = [];

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   MÉTADONNÉES UI
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
// Libellés et descriptions officiels (ListeChoixOptions) ; cartes affichées dans l'ordre
// officiel des types (FORMULAIRE_TYPES_ORDRE), comme l'accueil et les filtres.
export const FORM_TYPES: FormTypeInfo[] = ([
  {
    // tbl_items + tbl_nouvel_achat_unique
    type:        'Nouvel achat unique',
    label:       formulaireTypeLabel('Nouvel achat unique'),
    icon:        'bi bi-cart-plus',
    description: FORMULAIRE_TYPE_DESCRIPTIONS['Nouvel achat unique'],
    columns: [
      { name: 'titre_document',            required: true,  example: "Introduction à l'informatique" },
      { name: 'demandeur',                 required: true,  example: 'Marie Tremblay' },
      { name: 'bibliotheque',              required: true,  example: 'Sciences' },
      { name: 'isbn_issn',                 required: true,  example: '9782070360024' },
      { name: 'editeur',                   required: true,  example: 'Gallimard' },
      { name: 'categorie_document',        required: true,  example: 'Monographie' },
      { name: 'format_support',            required: true,  example: FORMATS.imprime },
      { name: 'devise_originale',          required: true,  example: 'CAD', condition: SAUF_BROUILLON },
      { name: 'prix_devise_originale',     required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'prix_cad',                  required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'fonds_budgetaire',          required: true,  example: 'SC-24', condition: SAUF_BROUILLON },
      ...FONDS_PARTAGES_COLUMNS,
      { name: 'source_information',        required: true,  example: 'https://www.example.com/livre' },
      { name: 'quantite',                  required: true,  example: '1' },
      { name: 'prix_unitaire_devise',      required: false, example: '49.95' },
      { name: 'priorite_demande',          required: false, example: 'Régulier' },
      { name: 'sous_titre',                required: false, example: 'Une introduction pratique' },
      { name: 'contenu_autochtone',        required: false, example: 'Non' },
      { name: 'date_publication',          required: true,  example: '2024' },
      { name: 'type_monographie',          required: false, example: 'Livre' },
      { name: 'format_electronique',       required: false, example: 'PDF' },
      { name: 'nombre_utilisateurs',       required: false, example: 'Accès illimité' },
      { name: 'lien_plateforme',           required: false, example: 'https://...' },
      { name: 'reserve_cours',             required: false, example: 'Oui' },
      { name: 'reserve_cours_sigle',       required: false, example: 'INFO-4200' },
      { name: 'reserve_cours_session',     required: false, example: 'Automne 2024' },
      { name: 'reserve_cours_enseignant',  required: false, example: 'Prof. Dupont' },
      { name: 'personne_aviser_disponible', required: false, example: 'prenom.nom@umontreal.ca', label: LIBELLE_AVISER_DISPONIBLE },
      { name: 'usager_aviser_reservation', required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'usager_aviser_activation',  required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'localisation_emplacement',  required: false, example: 'Rayon 3B' },
      { name: 'fonds_sn_projet',           required: false, example: 'RH000841', condition: SI_FONDS_SN },
      { name: 'id_ressource',              required: false, example: 'RES-2024-001' },
      { name: 'projets_speciaux',          required: false, example: "Ne s'applique pas" },
      { name: 'bordereau_imprime',         required: false, example: 'Non' },
      { name: 'note_commentaire',          required: false, example: 'À commander rapidement' },
      { name: 'nombre_titres_inclus',          required: false, example: '25' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'personne_a_aviser_courriel',    required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'format_pret_numerique',         required: false, example: "Ne s'applique pas" },
      { name: 'statut_bibliotheque',       required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',               required: false, example: 'Commandé' },
      { name: 'suivi_acq',                required: false, example: 'En attente fournisseur' },
      { name: 'note_acq',                 required: false, example: 'Vérifier CRKN' },
      { name: 'creation_notice_dtdm',      required: false, example: 'Non' },
      { name: 'catalogue',                 required: false, example: 'Complété' },
      { name: 'note_dtdm',                 required: false, example: 'OCN 123456789' },
      { name: 'note_interne_dtdm',         required: false, example: 'À vérifier avec le TDM' },
      { name: 'bibliotheque_note_interne',required: false, example: 'Note interne bibliothèque' },
    ]
  },
  {
    // tbl_items + tbl_nouvel_abonnement
    type:        'Nouvel abonnement',
    label:       formulaireTypeLabel('Nouvel abonnement'),
    icon:        'bi bi-newspaper',
    description: FORMULAIRE_TYPE_DESCRIPTIONS['Nouvel abonnement'],
    columns: [
      { name: 'titre_document',           required: true,  example: 'Nature' },
      { name: 'demandeur',                required: true,  example: 'Jean Dupont' },
      { name: 'bibliotheque',             required: true,  example: 'Sciences' },
      { name: 'isbn_issn',                 required: true,  example: '00280836' },
      { name: 'editeur',                   required: true,  example: 'Springer Nature' },
      { name: 'categorie_document',        required: true,  example: 'Périodique' },
      { name: 'format_support',            required: true,  example: FORMATS.electronique },
      { name: 'devise_originale',          required: true,  example: 'USD', condition: SAUF_BROUILLON },
      { name: 'prix_devise_originale',     required: true,  example: '900.00', condition: SAUF_BROUILLON },
      { name: 'prix_cad',                  required: true,  example: '1200.00', condition: SAUF_BROUILLON },
      { name: 'fonds_budgetaire',          required: true,  example: 'PE-001', condition: SAUF_BROUILLON },
      ...FONDS_PARTAGES_COLUMNS,
      { name: 'source_information',        required: true,  example: 'https://www.example.com' },
      { name: 'date_debut_abonnement',     required: true,  example: '2025-01-01' },
      { name: 'priorite_demande',          required: false, example: 'Régulier' },
      { name: 'sous_titre',                required: false, example: 'International Journal of Science' },
      { name: 'contenu_autochtone',        required: false, example: 'Non' },
      { name: 'nombre_titres_inclus',      required: false, example: '50' },
      { name: 'nombre_utilisateurs',       required: false, example: 'Accès illimité' },
      { name: 'lien_plateforme',           required: false, example: 'https://...' },
      { name: 'periode_couverte',          required: false, example: '2025' },
      { name: 'type_monographie',          required: false, example: 'Livre' },
      { name: 'personne_aviser_disponible', required: false, example: 'prenom.nom@umontreal.ca', label: LIBELLE_AVISER_DISPONIBLE },
      { name: 'usager_aviser_reservation', required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'usager_aviser_activation',  required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'personne_a_aviser_courriel',required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'localisation_emplacement',  required: false, example: 'Rayon 3B' },
      { name: 'fonds_sn_projet',           required: false, example: 'RH000841', condition: SI_FONDS_SN },
      { name: 'note_commentaire',          required: false, example: 'Renouvellement annuel' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'statut_bibliotheque',       required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',               required: false, example: 'Renouvelé' },
      { name: 'suivi_acq',                required: false, example: 'Négociation CRKN en cours' },
      { name: 'note_acq',                 required: false, example: 'Tarif consortial' },
      { name: 'creation_notice_dtdm',      required: false, example: 'Non' },
      { name: 'catalogue',                 required: false, example: 'Complété' },
      { name: 'note_dtdm',                 required: false, example: 'OCN 123456789' },
      { name: 'note_interne_dtdm',         required: false, example: 'À vérifier avec le TDM' },
      { name: 'bibliotheque_note_interne',required: false, example: 'Note interne bibliothèque' },
    ]
  },
  {
    // tbl_items + tbl_modification_ccol
    type:        'Modification et CCOL',
    label:       formulaireTypeLabel('Modification et CCOL'),
    icon:        'bi bi-pencil-square',
    description: FORMULAIRE_TYPE_DESCRIPTIONS['Modification et CCOL'],
    columns: [
      { name: 'titre_document',           required: true,  example: 'Les misérables' },
      { name: 'demandeur',                required: true,  example: 'Paul Martin' },
      { name: 'bibliotheque',             required: true,  example: 'Centrale' },
      { name: 'isbn_issn',                required: true,  example: '9782070360024' },
      { name: 'editeur',                  required: true,  example: 'Gallimard' },
      { name: 'precision_demande',         required: true,  example: 'Correction champ 245' },
      { name: 'categorie_document',        required: true,  example: 'Périodique' },
      { name: 'format_support',            required: true,  example: FORMATS.electronique },
      { name: 'devise_originale',          required: true,  example: 'CAD', condition: SI_ACHAT_CCOL },
      { name: 'prix_devise_originale',     required: true,  example: '49.95', condition: SI_ACHAT_CCOL },
      { name: 'prix_cad',                  required: true,  example: '49.95', condition: SI_ACHAT_CCOL },
      { name: 'fonds_budgetaire',          required: true,  example: 'PE-001', condition: SI_ACHAT_CCOL },
      ...FONDS_PARTAGES_COLUMNS,
      { name: 'source_information',        required: true,  example: 'https://www.example.com' },
      { name: 'priorite_demande',          required: false, example: 'Régulier' },
      { name: 'sous_titre',                required: false, example: 'Tome 2' },
      { name: 'contenu_autochtone',        required: false, example: 'Non' },
      { name: 'date_publication',          required: false, example: '2024' },
      { name: 'numero_oclc',               required: false, example: '12345678' },
      { name: 'periode_couverte',          required: false, example: '1996-2000 / vol.1, no.1' },
      { name: 'nombre_utilisateurs',       required: false, example: 'Accès illimité' },
      { name: 'lien_plateforme',           required: false, example: 'https://...' },
      { name: 'personne_aviser_disponible', required: false, example: 'prenom.nom@umontreal.ca', label: LIBELLE_AVISER_DISPONIBLE },
      { name: 'usager_aviser_reservation', required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'usager_aviser_activation',  required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'fonds_sn_projet',           required: false, example: 'RH000841', condition: SI_FONDS_SN },
      { name: 'note_commentaire',          required: false, example: 'Mise à jour champ 245' },
      { name: 'localisation_emplacement',      required: false, example: 'Rayon 3B' },
      { name: 'nombre_titres_inclus',          required: false, example: '25' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'personne_a_aviser_courriel',    required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'statut_bibliotheque',       required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',               required: false, example: 'Traité' },
      { name: 'suivi_acq',                required: false, example: 'Envoyé au catalogage' },
      { name: 'note_acq',                 required: false, example: '' },
      { name: 'creation_notice_dtdm',      required: false, example: 'Non' },
      { name: 'catalogue',                 required: false, example: 'Complété' },
      { name: 'note_dtdm',                 required: false, example: 'OCN 123456789' },
      { name: 'note_interne_dtdm',         required: false, example: 'À vérifier avec le TDM' },
      { name: 'bibliotheque_note_interne',required: false, example: 'Note interne bibliothèque' },
    ]
  },
  {
    // tbl_items + tbl_peb_tipasa_numerique
    type:        'PEB Tipasa numérique',
    label:       formulaireTypeLabel('PEB Tipasa numérique'),
    icon:        'bi bi-share',
    description: FORMULAIRE_TYPE_DESCRIPTIONS['PEB Tipasa numérique'],
    columns: [
      { name: 'titre_document',              required: true,  example: 'Article sur les réseaux' },
      { name: 'demandeur',                   required: true,  example: 'Sophie Côté' },
      { name: 'bibliotheque',                required: true,  example: 'Droit' },
      { name: 'isbn_issn',                   required: true,  example: '9782070360024' },
      { name: 'editeur',                     required: true,  example: 'Springer' },
      { name: 'categorie_document',          required: true,  example: 'Monographie' },
      { name: 'format_support',              required: true,  example: FORMATS.electronique },
      { name: 'devise_originale',            required: true,  example: 'CAD', condition: SAUF_BROUILLON },
      { name: 'prix_devise_originale',       required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'prix_cad',                    required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'fonds_budgetaire',            required: true,  example: 'PE-001', condition: SAUF_BROUILLON },
      { name: 'source_information',          required: true,  example: 'https://www.example.com' },
      { name: 'gobi_vu_format_numerique',    required: true,  example: 'GOBI' },
      { name: 'priorite_demande',            required: false, example: 'Urgent' },
      { name: 'sous_titre',                  required: false, example: 'Une introduction pratique' },
      { name: 'date_publication',            required: false, example: '2024' },
      { name: 'reference_tipasa',            required: false, example: 'TIP-2024-001' },
      { name: 'gobi_version_moins_365_usd',  required: false, example: 'Oui', condition: 'Obligatoire si gobi_vu_format_numerique = GOBI' },
      { name: 'libraires_version_moins_500_cad', required: false, example: '', condition: 'Obligatoire si gobi_vu_format_numerique = Leslibraires.ca' },
      { name: 'acq_responsable_courriel',    required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'lien_plateforme',             required: false, example: 'https://...' },
      { name: 'note_commentaire',            required: false, example: 'Délai urgent' },
      { name: 'localisation_emplacement',      required: false, example: 'Rayon 3B' },
      { name: 'nombre_titres_inclus',          required: false, example: '25' },
      { name: 'nombre_utilisateurs',           required: false, example: 'Accès illimité' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'personne_a_aviser_courriel',    required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'type_monographie',              required: false, example: 'Livre' },
      { name: 'statut_bibliotheque',         required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',                 required: false, example: 'En traitement' },
      { name: 'suivi_acq',                  required: false, example: 'GOBI consulté' },
      { name: 'note_acq',                   required: false, example: '' },
      { name: 'creation_notice_dtdm',        required: false, example: 'Non' },
      { name: 'catalogue',                   required: false, example: 'Complété' },
      { name: 'note_dtdm',                   required: false, example: 'OCN 123456789' },
      { name: 'note_interne_dtdm',           required: false, example: 'À vérifier avec le TDM' },
      { name: 'acq_responsable_nom',         required: false, example: 'Jean Tremblay' },
      { name: 'description_plateforme',      required: false, example: 'EBSCO' },
      { name: 'bibliotheque_note_interne',  required: false, example: 'Note interne bibliothèque' },
    ]
  },
  {
    // tbl_items + tbl_requete_acq
    type:        'Requête ACQ Accessibilité',
    label:       formulaireTypeLabel('Requête ACQ Accessibilité'),
    icon:        'bi bi-universal-access',
    description: FORMULAIRE_TYPE_DESCRIPTIONS['Requête ACQ Accessibilité'],
    columns: [
      // ── Champs communs ──
      { name: 'titre_document',               required: true,  example: 'Introduction aux mathématiques' },
      { name: 'demandeur',                    required: true,  example: 'Marie Tremblay' },
      { name: 'bibliotheque',                 required: true,  example: 'Service Accessibilité' },
      { name: 'isbn_issn',                    required: true,  example: '9782070360024' },
      { name: 'editeur',                      required: true,  example: 'PUF' },
      { name: 'format_support',               required: true,  example: FORMATS.imprime },
      { name: 'devise_originale',             required: true,  example: 'CAD', condition: SAUF_BROUILLON },
      { name: 'prix_devise_originale',        required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'prix_cad',                     required: true,  example: '49.95', condition: SAUF_BROUILLON },
      { name: 'fonds_budgetaire',             required: true,  example: 'SA-001', condition: SAUF_BROUILLON },
      { name: 'source_information',           required: true,  example: 'https://...' },
      { name: 'sous_titre',                   required: false, example: 'Vol. 2' },
      { name: 'date_publication',             required: false, example: '2023' },
      { name: 'priorite_demande',             required: false, example: 'Urgent' },
      { name: 'nombre_utilisateurs',          required: false, example: 'Accès illimité' },
      { name: 'format_pret_numerique',        required: false, example: "Ne s'applique pas" },
      { name: 'personne_a_aviser_courriel',   required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'note_commentaire',             required: false, example: 'Délai urgent' },
      // ── Champs spécifiques ──
      { name: 'reference_usager',                  required: false, example: 'ACC-2025-001' },
      { name: 'besoin_specifique_format',           required: true,  example: 'Électronique : acheter licence institutionnelle standard' },
      { name: 'type_monographie',                  required: false, example: 'Livre' },
      { name: 'fournisseur_contacte_sans_succes',  required: false, example: "Ne s'applique pas" },
      { name: 'exemplaire_detenu',                 required: false, example: 'OUI' },
      { name: 'exemplaire_electronique_detenu',    required: false, example: 'NON' },
      { name: 'verification_caeb',                 required: false, example: "Ne s'applique pas" },
      { name: 'verification_sqla',                 required: false, example: 'NON' },
      { name: 'verification_emma',                 required: false, example: 'NON' },
      { name: 'permalien_sofia',                   required: false, example: 'https://...' },
      { name: 'acq_numerisation_recommandee',      required: false, example: 'NON' },
      { name: 'acq_date_demande_editeur',          required: false, example: '2025-01-15' },
      { name: 'acq_date_livraison_estimee',        required: false, example: '2025-03-01' },
      { name: 'acq_responsable_courriel',          required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'localisation_emplacement',      required: false, example: 'Rayon 3B' },
      { name: 'nombre_titres_inclus',          required: false, example: '25' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'note_dtdm',                     required: false, example: 'OCN 123456789' },
      { name: 'catalogue',                     required: false, example: 'Complété' },
      { name: 'note_interne_dtdm',             required: false, example: 'À vérifier avec le TDM' },
      { name: 'statut_bibliotheque',                required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',                        required: false, example: 'Traité' },
      { name: 'suivi_acq',                         required: false, example: 'Commande éditeur' },
      { name: 'note_acq',                          required: false, example: 'Format accessible fourni' },
      { name: 'bibliotheque_note_interne',         required: false, example: 'Note interne bibliothèque' },
    ]
  },
  {
    // tbl_items + tbl_suggestion_achat
    type:        "Suggestion d'achat - Usager",
    label:       formulaireTypeLabel("Suggestion d'achat - Usager"),
    icon:        'bi bi-lightbulb',
    description: FORMULAIRE_TYPE_DESCRIPTIONS["Suggestion d'achat - Usager"],
    columns: [
      // ── Champs communs ──
      { name: 'titre_document',               required: true,  example: 'Machine Learning Pro' },
      { name: 'demandeur',                    required: true,  example: 'Prof. Lavoie' },
      { name: 'bibliotheque',                 required: true,  example: 'Informatique' },
      { name: 'isbn_issn',                    required: false, example: '9782070360024' },
      { name: 'editeur',                      required: true,  example: 'O\'Reilly' },
      { name: 'categorie_document',           required: true,  example: 'Monographie' },
      { name: 'format_support',               required: true,  example: FORMATS.imprime },
      { name: 'devise_originale',             required: true,  example: 'CAD', condition: SAUF_BROUILLON },
      { name: 'prix_devise_originale',        required: true,  example: '79.95', condition: SAUF_BROUILLON },
      { name: 'prix_cad',                     required: true,  example: '79.95', condition: SAUF_BROUILLON },
      { name: 'fonds_budgetaire',             required: true,  example: 'SC-001', condition: SAUF_BROUILLON },
      { name: 'source_information',           required: true,  example: 'https://...', condition: 'Ou date_publication' },
      { name: 'sous_titre',                   required: false, example: 'Une approche pratique' },
      { name: 'date_publication',             required: false, example: '2024' },
      { name: 'priorite_demande',             required: false, example: 'Régulier' },
      { name: 'note_commentaire',             required: false, example: 'Besoin pour le cours' },
      // ── Champs spécifiques ──
      { name: 'auteur',                       required: true,  example: 'Jean Dupont' },
      { name: 'usager_statut',                required: true,  example: 'Étudiant 2e cycle' },
      { name: 'usager_faculte',               required: true,  example: 'Faculté des sciences' },
      { name: 'usager_courriel',              required: true,  example: 'prenom.nom@umontreal.ca' },
      { name: 'bibliothecaire_disciplinaire', required: true,  example: 'biblio@umontreal.ca' },
      { name: 'usager_nom',                   required: false, example: 'Marie Tremblay' },
      { name: 'acq_isbn',                     required: false, example: '9782070360024' },
      { name: 'date_requise_cours',           required: false, example: '2025-09-01' },
      { name: 'reserve_cours',                required: false, example: 'Oui' },
      { name: 'reserve_cours_sigle',          required: false, example: 'INFO-4200' },
      { name: 'bordereau_imprime',            required: false, example: 'Non' },
      { name: 'aviser_reservation',           required: false, example: 'Oui' },
      { name: 'aviser_reception',             required: false, example: 'Oui' },
      { name: 'note_usager',                  required: false, example: 'Besoin urgent pour le cours' },
      { name: 'techdoc_suggestion_transmise', required: false, example: 'Oui' },
      { name: 'techdoc_tri_notes',            required: false, example: 'Vérifié, transmis à la bibliothèque' },
      { name: 'acq_responsable_courriel',     required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'acq_raison_annulation',        required: false, example: 'Déjà en collection' },
      { name: 'localisation_emplacement',      required: false, example: 'Rayon 3B' },
      { name: 'nombre_titres_inclus',          required: false, example: '25' },
      { name: 'nombre_utilisateurs',           required: false, example: 'Accès illimité' },
      { name: 'personne_a_aviser_nom',         required: false, example: 'Prénom Nom' },
      { name: 'personne_a_aviser_courriel',    required: false, example: 'prenom.nom@umontreal.ca' },
      { name: 'type_document',                 required: false, example: 'Livre' },
      { name: 'edition',                       required: false, example: '2e édition' },
      { name: 'acq_responsable_nom',           required: false, example: 'Jean Tremblay' },
      { name: 'statut_bibliotheque',          required: false, example: 'Soumettre aux ACQ' },
      { name: 'statut_acq',                   required: false, example: 'Approuvé' },
      { name: 'suivi_acq',                    required: false, example: 'Commandé chez fournisseur' },
      { name: 'note_acq',                     required: false, example: 'Vérifier disponibilité' },
      { name: 'creation_notice_dtdm',         required: false, example: 'Non' },
      { name: 'catalogue',                    required: false, example: 'Complété' },
      { name: 'note_dtdm',                    required: false, example: 'OCN 123456789' },
      { name: 'note_interne_dtdm',            required: false, example: 'À vérifier avec le TDM' },
      { name: 'bibliotheque_note_interne',    required: false, example: 'Note interne bibliothèque' },
    ]
  },
] as FormTypeInfo[]).sort((a, b) => FORMULAIRE_TYPES_ORDRE.indexOf(a.type) - FORMULAIRE_TYPES_ORDRE.indexOf(b.type));

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SERVICE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
@Injectable({ providedIn: 'root' })
export class ImportService {

  private readonly baseUrl = `${environment.apiUrl}/import`;

  constructor(private http: HttpClient) {}

  importFile(type: FormType, file: File): Observable<ImportResult> {
    const fd = new FormData();
    fd.append('file', file);
    const prenom = sessionStorage.getItem('prenomAdmin') ?? '';
    const nom    = sessionStorage.getItem('nomAdmin')    ?? '';
    fd.append('utilisateur', `${prenom} ${nom}`.trim() || 'Inconnu');
    return this.http.post<ImportResult>(
      `${this.baseUrl}/${encodeURIComponent(type)}`,
      fd
    );
  }

  downloadTemplate(type: FormType): void {
    const info = FORM_TYPES.find(f => f.type === type);
    if (!info) return;

    const filename = `modele_import_${type.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
    const headers  = info.columns.map(c => c.name);
    const required = info.columns.map(c => c.required ? 'REQUIS' : 'Optionnel');
    const examples = info.columns.map(c => c.example);

    const ws = XLSX.utils.aoa_to_sheet([headers, required, examples]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Import');
    XLSX.writeFile(wb, filename);
  }
}