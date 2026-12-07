import { Component, Input } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, UserRole } from '../../services/auth.service';

/** Espace de travail où la FAQ est consultée : Service des acquisitions ou Espace de dépôt (/usager). */
export type EspaceFaq = 'admin' | 'depot';

interface FaqItem {
  question: string;
  answer: string;
  answerHtml?: string;
  /** Restriction d'accès affichée en tête de la réponse. */
  avertissement?: string;
  open: boolean;
  /** Profils qui voient la question. */
  roles: UserRole[];
  /** Espace où la question est utile ; absent = les deux. */
  espace?: EspaceFaq;
}

/* Groupes de profils — le SuperAdmin hérite de tout ce que voit l'Admin. */
const ADMINS: UserRole[]        = ['Admin', 'SuperAdmin'];
/** Personnes qui remplissent les 6 formulaires et suivent « Mes demandes » dans l'Espace de dépôt. */
const DEMANDEURS: UserRole[]    = ['Employe', 'TechDocTri', 'TDM', 'Admin', 'SuperAdmin'];
/** Profils qui travaillent dans les deux espaces : leur FAQ suit l'espace consulté. */
const DEUX_ESPACES: UserRole[]  = ['TDM', 'Admin', 'SuperAdmin'];

const UL = 'style="margin:.4rem 0 .2rem 1.1rem;padding:0"';
const CONTACT_MIGRATION = 'Consultez Gabrielle Mathieu Dupuis avant d\'utiliser cette fonction.';

@Component({
  selector: 'app-faq',
  templateUrl: './faq.component.html',
  styleUrls: ['./faq.component.css']
})
export class FaqComponent {

  @Input() espace: EspaceFaq = 'admin';
  /** Page autonome (/aide), ouverte dans un nouvel onglet pour suivre les instructions à côté. */
  readonly pleinePage: boolean;

  constructor(public auth: AuthService, route: ActivatedRoute, private router: Router, private location: Location) {
    this.pleinePage = !!route.snapshot.data['pleinePage'];
    if (this.pleinePage) {
      this.espace = route.snapshot.queryParamMap.get('espace') === 'depot' ? 'depot' : 'admin';
    }
  }

  isOpen = false;

  items: FaqItem[] = [

    /* ━━ ADMIN / SUPERADMIN ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
    {
      question: 'Comment traiter une nouvelle demande soumise par une bibliothèque ?',
      answerHtml: `Passez par <strong>Rechercher</strong> : filtrez par exemple par <strong>fonds</strong> pour retrouver les demandes qui vous concernent, puis cliquez sur l'icône <strong>Décision ACQ</strong> (presse-papiers coché) de la ligne.
        <br><br><strong>Registres → Demandes par forms</strong> liste toutes les soumissions, y compris les suggestions refusées au tri ou en attente de triage. Cliquez sur la flèche à droite d'une ligne pour ouvrir le panneau, puis sur <strong>Décision ACQ</strong> (disponible une fois la demande au statut <strong>Soumettre aux ACQ</strong>).
        <br><br>Sur la page de décision, deux champs distincts permettent de suivre la demande :
        <ul ${UL}>
          <li><strong>Statut de la demande</strong> : En attente, En traitement, Complétée, Demande annulée ou Budget atteint</li>
          <li><strong>Suivi de la demande</strong> (obligatoire) : précise concrètement où en est la demande (commande créée, ressource activée, envoi en bibliothèque, etc.)</li>
        </ul>
        Ajoutez une note dans <strong>Acquisitions : Note / Commentaire</strong> au besoin, puis enregistrez.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Comment fonctionne l\'envoi d\'un courriel après une décision ACQ ?',
      answerHtml: `Rien n'est envoyé automatiquement. Dans l'onglet <strong>Décision ACQ</strong>, l'encadré <strong>Courriel</strong> propose :
        <ul ${UL}>
          <li><strong>De</strong> : acqmono ou acqperi (acqperi par défaut pour un fonds PE)</li>
          <li><strong>À</strong> : le demandeur et, selon ce qui a été rempli dans le formulaire, le ou la bibliothécaire disciplinaire et les personnes à aviser (réservation, activation, disponibilité…) ; cochez celles à prévenir</li>
          <li>un <strong>lien</strong> et une <strong>pièce jointe</strong> (3 Mo maximum), facultatifs</li>
        </ul>
        Deux boutons sont proposés en bas de l'onglet :
        <ul ${UL}>
          <li><strong>Enregistrer</strong> : sauvegarde seulement, aucun courriel</li>
          <li><strong>Enregistrer et envoyer le courriel</strong> : sauvegarde et prévient les destinataires cochés</li>
        </ul>
        Ce second bouton n'apparaît que dans l'onglet <strong>Décision ACQ</strong> (pas dans les onglets TechDoc Tri ou TDM) et reste grisé tant que le <strong>Suivi</strong> n'est pas choisi ou qu'aucun destinataire n'est coché. Il n'est pas proposé en aperçu d'un autre profil.
        <br><br>Le courriel reprend le <strong>statut</strong> et le <strong>suivi de la demande</strong>, votre note et les informations de la demande (document, bibliothèque, priorité…, sans prix ni fonds) ; il n'y a pas de notion d'« approuvé » ou de « refusé ».`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Comment transmettre une demande à l\'équipe TDM pour la création d\'une notice ?',
      answerHtml: `Sur la page de décision ACQ, activez <strong>Création de notice TDM (Acquisitions)</strong> (activé par défaut pour les formats imprimés).
        <br><br>À l'enregistrement, la demande apparaît dans la file <strong>Mes items à traiter</strong> de l'équipe TDM. Aucun courriel n'est envoyé.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Comment filtrer et retrouver efficacement une demande ?',
      answerHtml: `La page <strong>Rechercher</strong> propose plusieurs filtres combinables : type de formulaire, bibliothèque, priorité, fonds, <strong>Statut ACQ</strong> et <strong>Suivi ACQ</strong>. Chaque filtre accepte plusieurs valeurs (cochez-les dans sa liste). La recherche texte couvre le titre, l'ISBN, l'éditeur et le demandeur ; tapez par exemple <strong>#12</strong> pour retrouver directement l'item numéro 12.
        <br><br>Le bouton <strong>Colonnes</strong> permet de choisir les colonnes affichées et leur ordre (glisser-déposer) ; ce choix est enregistré pour votre compte. Le bouton <strong>Excel</strong> exporte tous les résultats des filtres appliqués, avec les colonnes affichées. Les icônes d'une ligne (consulter, décision, modifier) s'ouvrent aussi dans un nouvel onglet par un clic droit ; la suppression d'un item se fait depuis sa fiche.
        <br><br>Vous pouvez enregistrer vos combinaisons de filtres dans <strong>Favoris</strong> pour les réappliquer en un clic. Le bouton à droite affiche le nombre de filtres actifs et permet de tout réinitialiser d'un coup. Vos filtres restent en mémoire même si vous ouvrez une fiche puis revenez à la liste.
        <br><br>Les informations reprises de l'ancien formulaire (par exemple le numéro Mentor ou la date de création initiale) n'ont pas de champ dédié : elles ne sont ni filtrables ni trouvables par la recherche, mais restent visibles dans le champ <strong>Acquisitions : Note / Commentaire</strong> de la fiche.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Comment utiliser l\'import en lot ?',
      avertissement: CONTACT_MIGRATION,
      answerHtml: `Accédez à <strong>Import</strong> dans le menu, puis :
        <ul ${UL}>
          <li>Sélectionnez le <strong>type de formulaire</strong> correspondant aux données à importer</li>
          <li>Téléchargez le <strong>fichier modèle Excel</strong> : il indique les colonnes requises et optionnelles, avec des exemples</li>
          <li>Remplissez le fichier en respectant le format des colonnes obligatoires</li>
          <li>Déposez-le dans la zone d'import</li>
        </ul>
        L'application valide chaque ligne et affiche un <strong>rapport détaillé</strong> : nombre d'insertions réussies et erreurs, avec leur numéro de ligne. L'historique des imports reste consultable dans <strong>Registres → Liste des imports</strong>.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Comment lire le tableau de bord des acquisitions ?',
      answerHtml: `Le tableau de bord affiche :
        <ul ${UL}>
          <li><strong>4 compteurs cliquables</strong> : total des demandes, demandes en attente, demandes urgentes en attente et demandes traitées ; chacun ouvre la liste filtrée correspondante dans Rechercher</li>
          <li><strong>Catalogue des types</strong> : un accès rapide pour créer une nouvelle demande de chaque type</li>
          <li><strong>Répartitions</strong> par type de formulaire, par bibliothèque et par statut/suivi ACQ, cliquables elles aussi</li>
          <li><strong>Top 5 des demandeurs</strong> : un clic sur un nom ouvre ses demandes</li>
        </ul>`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: 'Où gérer les fonds budgétaires, les bibliothèques et les taux de change ?',
      avertissement: 'Modification réservée aux SuperAdmin. ' + CONTACT_MIGRATION,
      answerHtml: `Dans le menu <strong>Configuration</strong> :
        <ul ${UL}>
          <li><strong>Fonds budgétaires</strong> et <strong>Bibliothèques</strong> : les listes proposées dans les formulaires</li>
          <li><strong>Taux de change</strong> : les taux de conversion en CAD, par période. Ils servent au calcul automatique du <strong>Prix en CAD</strong> dans les formulaires.</li>
        </ul>
        Les Admin peuvent consulter ces listes ; l'ajout et la modification sont réservés aux SuperAdmin.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },
    {
      question: "Puis-je superviser le tri des suggestions d'achats usagers ?",
      answerHtml: `Oui. La page <strong>Tri des suggestions</strong> du portail (<a href="/usager/tri">/usager/tri</a>) vous est accessible, comme à l'équipe TechDoc. Vous y voyez les suggestions de la communauté UdeM en attente de tri ainsi que l'historique des décisions, et pouvez trier vous-même une suggestion au besoin.
        <br><br>Une suggestion n'apparaît dans vos demandes qu'une fois acceptée par TechDoc, complétée puis <strong>soumise aux ACQ</strong>.`,
      answer: '', open: false, roles: ADMINS, espace: 'admin'
    },

    /* ━━ SUPERADMIN ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
    {
      question: 'Comment donner un accès ou changer le rôle d\'une personne ?',
      avertissement: 'Visible pour les SuperAdmin seulement.',
      answerHtml: `Dans <strong>Configuration → Utilisateurs</strong>, cliquez sur <strong>Nouvel usager</strong>, saisissez son <strong>courriel UdeM</strong> et choisissez son rôle :
        <ul ${UL}>
          <li><strong>Employé</strong> : personnel des bibliothèques (formulaires, Mes demandes)</li>
          <li><strong>TechDoc</strong> : tri des suggestions d'achats usagers, en plus des formulaires</li>
          <li><strong>TDM</strong> : création de notices pour les items qui lui sont transmis</li>
          <li><strong>Admin</strong> : Service des acquisitions (traitement, import, consultation de la configuration)</li>
          <li><strong>SuperAdmin</strong> : Admin, plus la modification de la configuration et la gestion des utilisateurs</li>
        </ul>
        Le rôle s'applique dès la prochaine connexion. Une personne absente de la liste reçoit un rôle par défaut à sa première connexion (Employé si elle fait partie du personnel des bibliothèques, Usager sinon). <strong>Retirer l'accès</strong> supprime la personne de la liste.`,
      answer: '', open: false, roles: ['SuperAdmin'], espace: 'admin'
    },

    /* ━━ TDM ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
    {
      question: 'Comment une demande arrive-t-elle dans ma file TDM ?',
      answerHtml: `Lorsque le Service des acquisitions traite une demande et active <strong>Création de notice TDM</strong>, elle apparaît dans <strong>Mes items à traiter</strong>, accessible depuis l'accueil du portail. Aucun courriel n'est envoyé.
        <br><br>Le compteur <strong>Total à trier — équipe TDM</strong> de l'accueil indique le nombre d'items en attente.`,
      answer: '', open: false, roles: ['TDM']
    },
    {
      question: 'Comment retrouver les items à traiter en priorité ?',
      answerHtml: `Dans <strong>Mes items à traiter</strong>, la recherche couvre le titre, l'ISBN et le demandeur. Le filtre de statut propose :
        <ul ${UL}>
          <li><strong>En attente de traitement</strong></li>
          <li><strong>Urgentes, en attente</strong> : les demandes à priorité urgente</li>
          <li><strong>Tous mes items</strong> : y compris ceux déjà traités</li>
        </ul>
        Chaque ligne affiche la bibliothèque, la priorité, le statut et la date de réception.`,
      answer: '', open: false, roles: ['TDM']
    },
    {
      question: 'Comment traiter un item (choix de notice) ?',
      answerHtml: `Cliquez sur <strong>Traiter</strong> à côté de l'item. La fiche présente les informations de la demande (éditeur, ISBN, format, note de la bibliothèque…) en lecture seule, puis l'onglet <strong>TDM – Choix de notice</strong>, le seul modifiable :
        <ul ${UL}>
          <li><strong>TDM : Numéro OCLC</strong></li>
          <li><strong>TDM : Note interne</strong></li>
          <li><strong>Suivi Catalogage</strong> : choisissez <strong>Complété</strong> une fois le travail terminé</li>
        </ul>
        Cliquez sur <strong>Enregistrer</strong>.`,
      answer: '', open: false, roles: ['TDM']
    },
    {
      question: 'Puis-je modifier le statut ACQ ou prévenir le demandeur ?',
      answerHtml: `Non. Les champs du Service des acquisitions (statut, suivi, note ACQ) sont affichés en lecture seule, et l'envoi du courriel au demandeur reste réservé aux ACQ.
        <br><br>Pour signaler un problème sur une demande (informations manquantes, document introuvable…), utilisez <strong>TDM : Note interne</strong> ou communiquez directement avec le Service des acquisitions.`,
      answer: '', open: false, roles: ['TDM']
    },

    /* ━━ TECHDOC ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
    {
      question: 'Comment trier une suggestion de la communauté UdeM ?',
      answerHtml: `Depuis l'accueil, ouvrez <strong>Tri des suggestions</strong>. Les suggestions marquées <strong>À trier</strong> attendent une décision ; cliquez sur <strong>Décider</strong> pour voir tous les champs soumis, puis répondez à <strong>Accepter cette suggestion ?</strong> :
        <ul ${UL}>
          <li><strong>Oui</strong> : le commentaire est facultatif</li>
          <li><strong>Non</strong> : choisissez la <strong>raison du refus</strong> ; le commentaire devient obligatoire pour la raison <strong>Autre</strong></li>
        </ul>
        Votre réponse est un <strong>avis</strong>. Dans les deux cas, la suggestion s'ouvre dans le formulaire, à compléter puis à soumettre aux ACQ, qui voient votre avis et votre commentaire et prennent la décision finale. Après un refus, vous pouvez aussi la fermer au statut <strong>Suggestion refusée</strong> avec le bouton <strong>Envoyer</strong> : elle n'est alors pas soumise aux ACQ et ne peut plus être modifiée. Aucun courriel n'est envoyé au demandeur à cette étape ; il reçoit la confirmation une fois la demande traitée par les ACQ. Une décision ne peut être prise qu'une fois : si une collègue ou un collègue a déjà trié la suggestion, un message vous l'indique.`,
      answer: '', open: false, roles: ['TechDocTri']
    },
    {
      question: 'Que se passe-t-il après avoir accepté une suggestion ?',
      answerHtml: `<strong>Accepter et compléter</strong> ouvre la suggestion dans le formulaire de <strong>suggestion d'achat</strong>, déjà rempli avec les informations du demandeur. Complétez les champs manquants (fonds, prix, format…), puis choisissez <strong>Soumettre aux ACQ</strong>.
        <br><br>Tant qu'elle n'est pas soumise, la suggestion reste marquée <strong>À compléter</strong> dans la file de tri : le bouton <strong>Compléter</strong> permet d'y revenir. Une fois soumise, le Service des acquisitions reçoit un courriel et la traite comme les autres demandes.`,
      answer: '', open: false, roles: ['TechDocTri']
    },
    {
      question: 'Comment suivre les suggestions déjà triées ?',
      answerHtml: `La file de tri conserve l'historique de toute l'équipe : date du tri, document, décision, commentaire et personne qui a trié. Le filtre de statut permet par exemple de n'afficher que les suggestions <strong>Soumises aux ACQ</strong>.
        <br><br>En cliquant sur <strong>Détails</strong>, vous voyez aussi le <strong>Statut</strong> et le <strong>Suivi</strong> laissés par les ACQ une fois la demande traitée.`,
      answer: '', open: false, roles: ['TechDocTri']
    },
    {
      question: 'Comment suis-je avisé·e d\'une nouvelle suggestion ?',
      answerHtml: `Chaque nouvelle suggestion envoyée par la communauté UdeM déclenche un courriel à l'équipe TechDoc, avec le lien vers la file de tri. Le compteur <strong>Tri des suggestions</strong> de l'accueil indique aussi le nombre de suggestions en attente.
        <br><br>Les suggestions publiques ne sont pas visibles par les ACQ avant d'avoir été acceptées et soumises par votre équipe.`,
      answer: '', open: false, roles: ['TechDocTri']
    },

    /* ━━ DEMANDEURS (Employé, TechDoc) ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
    {
      question: 'Quels sont les 6 types de formulaire et lesquels utiliser ?',
      answerHtml: `Le portail propose 6 types de demandes, en deux groupes :
        <br><strong>Développement des collections</strong>
        <ul style="margin:.3rem 0 .5rem 1.1rem;padding:0;line-height:1.7">
          <li><strong>Nouvel achat unique</strong> : demander l'achat de documents (sans frais annuels récurrents).</li>
          <li><strong>Nouvel abonnement</strong> : demander un nouvel abonnement (frais annuels récurrents).</li>
          <li><strong>Modification et CCOL</strong> : demander une modification à un abonnement actif ou l'achat d'un complément de collection (CCOL).</li>
        </ul>
        <strong>Acquisitions pour les usagers</strong>
        <ul style="margin:.3rem 0 .3rem 1.1rem;padding:0;line-height:1.7">
          <li><strong>Accessibilité</strong> : demander un document pour une personne en situation de handicap. Exclusif au Service Accessibilité.</li>
          <li><strong>Suggestion d'achat - Usager</strong> : demander l'achat de documents ayant fait l'objet d'une suggestion d'achat sur le site des bibliothèques. Exclusif à l'équipe Suggestions d'achat.</li>
          <li><strong>PEB numérique</strong> : demander l'achat de documents découlant de demandes de prêt entre bibliothèques. Exclusif à l'équipe du PEB.</li>
        </ul>
        En cas de doute sur le bon type, indiquez votre question dans le champ <strong>Bibliothèque : Note / Commentaire / Question</strong> et l'équipe des Acquisitions vous orientera.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
    {
      question: 'Que se passe-t-il après l\'envoi d\'un formulaire, et comment suivre ma demande ?',
      answerHtml: `Votre demande est enregistrée et visible dans <strong>Mes demandes</strong> avec le badge <strong>Non envoyé aux ACQ</strong> tant qu'elle n'a pas été transmise. Choisissez le statut <strong>Soumettre aux ACQ</strong> pour l'envoyer à l'équipe : le badge passe alors à <strong>ACQ en attente</strong>, et vous recevez un accusé de réception par courriel.
        <br><br>Une fois traitée, le badge devient <strong>ACQ traité</strong> et la carte affiche le <strong>Statut</strong> et le <strong>Suivi</strong> laissés par l'équipe des Acquisitions, qui peut aussi vous écrire pour vous informer de la suite.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
    {
      question: 'Comment filtrer ou exporter mes demandes ?',
      answerHtml: `Dans <strong>Mes demandes</strong>, plusieurs filtres sont disponibles : recherche par titre, type de formulaire, bibliothèque, statut et plage de dates. Un compteur affiche le nombre de résultats, et <strong>Réinitialiser</strong> efface tous les filtres d'un coup.
        <br><br><strong>Exporter</strong> télécharge la liste filtrée en Excel, avec tous les détails de chaque demande.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
    {
      question: 'Comment remplir les champs prix, devise et fonds budgétaire ?',
      answerHtml: `Le formulaire comporte trois champs liés au prix :
        <ul ${UL}>
          <li><strong>Devise originale</strong> : une liste déroulante ; choisissez <strong>Autre</strong> si la devise recherchée n'y figure pas</li>
          <li><strong>Prix en devise originale</strong> : le prix tel qu'affiché sur la source</li>
          <li><strong>Prix en CAD</strong> : calculé automatiquement dès que la devise choisie peut être convertie</li>
        </ul>
        Le <strong>Fonds budgétaire</strong> fonctionne de la même façon : une liste avec recherche, et une option <strong>Autre</strong> si le bon fonds n'y figure pas.
        <br><br>Si l'achat doit être réparti entre plusieurs fonds, utilisez le bouton <strong>+</strong> à côté du champ : chaque ligne ajoutée a sa propre devise et son prix ; le pourcentage de chaque fonds est calculé automatiquement à partir de son prix en CAD et peut être corrigé au besoin.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
    {
      question: 'Où consulter les taux de change utilisés pour la conversion ?',
      answerHtml: `Sur l'accueil du portail, l'encadré <strong>Taux sécurisé USD</strong>, en haut à droite, affiche le taux du dollar américain pour la période en vigueur (lecture seule). Cliquez dessus pour voir le détail de toutes les devises.
        <br><br>Ce sont ces taux qui servent au calcul automatique du <strong>Prix en CAD</strong> dans les formulaires.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
    {
      question: 'Comment joindre un fichier à ma demande ?',
      answerHtml: `Dans la section <strong>Pièces jointes</strong> du formulaire, vous pouvez joindre jusqu'à <strong>3 fichiers</strong> (10 Mo chacun) : PDF, Word, Excel, courriel (.msg/.eml) ou image (.jpg/.png).
        <br><br>Elles restent consultables et téléchargeables depuis <strong>Mes demandes</strong> une fois la demande enregistrée.`,
      answer: '', open: false, roles: DEMANDEURS, espace: 'depot'
    },
  ];

  /** Questions propres au profil connecté. Le rôle Usager (communauté UdeM) n'a accès qu'au
   *  formulaire public intégré (/suggestion-public), où la FAQ n'est pas affichée. */
  get visibleItems(): FaqItem[] {
    const role = this.auth.role;
    if (!role) return [];
    // ACQ et TDM ont les deux espaces : questions de l'espace consulté seulement.
    const selonEspace = DEUX_ESPACES.includes(role);
    return this.items.filter(item =>
      item.roles.includes(role) && (!selonEspace || !item.espace || item.espace === this.espace));
  }

  get enEspaceDepot(): boolean { return this.espace === 'depot'; }

  toggle(): void {
    this.isOpen = !this.isOpen;
    if (!this.isOpen) {
      this.items.forEach(i => i.open = false);
    }
  }

  /** En page autonome, plusieurs réponses peuvent rester ouvertes. */
  toggleItem(item: FaqItem): void {
    const wasOpen = item.open;
    if (!this.pleinePage) this.items.forEach(i => i.open = false);
    item.open = !wasOpen;
  }

  /** window.open garde le lien avec cet onglet : la session (sessionStorage) est recopiée. */
  ouvrirNouvelOnglet(): void {
    const url = this.router.serializeUrl(this.router.createUrlTree(['/aide'], { queryParams: { espace: this.espace } }));
    window.open(this.location.prepareExternalUrl(url), '_blank');
    this.close();
  }

  close(): void {
    this.isOpen = false;
    this.items.forEach(i => i.open = false);
  }
}
