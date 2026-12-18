import { annoncerDeconnexion } from '../lib/SessionPartagee';
import { Injectable, Inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, of, firstValueFrom } from 'rxjs';
import { tap, delay, map, catchError } from 'rxjs/operators';
import { environment } from '../../environments/environment';

interface MeResponse {
  success: boolean;
  data: {
    sub: string;
    email: string;
    nom: string;
    prenom: string;
    groupe: string;
    role: UserRole;
  };
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   TYPES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
/** 'Employe' = ancien rôle 'Usager' (personnel des bibliothèques, membre du groupe Azure AD
 *  bib-usagers), renommé pour laisser 'Usager' au nouveau rôle, plus restreint (toute
 *  personne avec un compte UdeM — accès à ses seules demandes). Valeur sans accent (comme
 *  les autres rôles) ; "Employé" n'apparaît qu'à l'affichage, voir roleLabel().
 *  'TechDocTri' = équipe de tri des suggestions publiques : mêmes formulaires que l'Employé, plus
 *  la file de tri et son historique partagé (/usager/tri). */
export type UserRole = 'SuperAdmin' | 'Admin' | 'TDM' | 'TechDocTri' | 'Employe' | 'Usager';

/** Message échangé entre la fenêtre de connexion (popup) et le formulaire public embarqué
 *  en <iframe> — voir loginWithPopup() et AuthCallbackComponent (?popup=1). */
export const AUTH_POPUP_MESSAGE = 'chaine-achat:auth-token';

export interface SimulatedProfile {
  role:     UserRole;
  nom:      string;
  prenom:   string;
  courriel: string;
  groupe:   string;
  /** Affiché sur la carte de sélection */
  label:    string;
  /** Sous-titre optionnel entre le label et la description (ex. nom complet d'un acronyme). */
  subtitle?: string;
  description: string;
  icon:     string;
}

/**
 * Profils de simulation pour l'installation locale (dev uniquement — voir isProduction
 * dans login.component.ts). En production, la connexion passe par Azure AD (loginWithAzure).
 */
export const SIMULATED_PROFILES: SimulatedProfile[] = [
  {
    role:        'SuperAdmin',
    nom:         'Système',
    prenom:      'Super',
    courriel:    'superadmin@bib.umontreal.ca',
    groupe:      'Gestionnaire',
    label:       'Super administrateur',
    subtitle:    'Gestion des comptes et des accès',
    description: 'Tout ce que voit le Services des acquisitions, plus la création des profils utilisateurs',
    icon:        'bi-shield-fill-check',
  },
  {
    role:        'Admin',
    nom:         'Admin',
    prenom:      'Système',
    courriel:    'admin@bib.umontreal.ca',
    groupe:      'Gestionnaire',
    label:       'Services des acquisitions',
    description: 'Tableau de bord, rapports, recherche et gestion des demandes',
    icon:        'bi-shield-lock-fill',
  },
  {
    role:        'TDM',
    nom:         'TDM',
    prenom:      'Agent',
    courriel:    'tdm@bib.umontreal.ca',
    groupe:      'TDM',
    label:       'TDM',
    subtitle:    'Traitement documentaire et métadonnées',
    description: 'Mêmes accès que les Services des acquisitions, sauf modification/suppression des items, courriels aux usagers, Import et Registres',
    icon:        'bi-journal-bookmark-fill',
  },
  {
    role:        'TechDocTri',
    nom:         'TechDocTri',
    prenom:      'Test',
    courriel:    'techdoc@umontreal.ca',
    groupe:      'TechDocTri',
    label:       'TechDocTri',
    subtitle:    "Équipe de tri des suggestions d'achats usagers",
    description: "Tri des suggestions de la communauté UdeM, historique de l'équipe et formulaires de demande",
    icon:        'bi-funnel-fill',
  },
  {
    role:        'Employe',
    nom:         'Bibliothèques',
    prenom:      'Test',
    courriel:    'employe@umontreal.ca',
    groupe:      'Employé',
    label:       'Bibliothèques',
    subtitle:    'Personnel des bibliothèques (bib-usagers)',
    description: 'Formulaires de demande, suivi de mes demandes et consultation de toutes les demandes',
    icon:        'bi-person-fill',
  },
  {
    role:        'Usager',
    nom:         'UdeM',
    prenom:      'Test',
    courriel:    'usager@umontreal.ca',
    groupe:      'Usager',
    label:       'Communauté UdeM',
    subtitle:    'Toute personne avec un compte UdeM',
    description: "Formulaire public de suggestion d'achat seulement",
    icon:        'bi-person',
  },
];

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SERVICE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
@Injectable()
export class AuthService {

  isLoggedIn: boolean =
    sessionStorage.getItem('role') !== null &&
    sessionStorage.getItem('role') !== '';

  /** Page demandée avant la connexion (ex. item ouvert dans un nouvel onglet, qui n'hérite pas
   *  toujours de la session) : conservée dans localStorage pour survivre à l'aller-retour
   *  Azure AD (rechargement complet de la page), puis effacée une fois utilisée. */
  private static readonly CLE_REDIRECTION = 'redirectionApresConnexion';
  private static readonly DUREE_REDIRECTION = 10 * 60 * 1000;
  get redirectUrl(): string {
    try {
      const v = JSON.parse(localStorage.getItem(AuthService.CLE_REDIRECTION) || 'null');
      return v?.url && Date.now() - v.t < AuthService.DUREE_REDIRECTION ? v.url : '/accueil';
    } catch { return '/accueil'; }
  }
  set redirectUrl(url: string) {
    try {
      if (!url || url === '/accueil' || url.startsWith('/login')) localStorage.removeItem(AuthService.CLE_REDIRECTION);
      else localStorage.setItem(AuthService.CLE_REDIRECTION, JSON.stringify({ url, t: Date.now() }));
    } catch { /* stockage indisponible : retour au Tableau de bord */ }
  }

  private readonly apiUrl = environment.apiUrl;

  constructor(
    @Inject(DOCUMENT) readonly document: Document,
    private http: HttpClient
  ) {}

  /* ── Accesseurs de rôle ──────────────────────── */

  get role(): UserRole | null {
    return sessionStorage.getItem('role') as UserRole | null;
  }

  get token(): string | null    { return sessionStorage.getItem('jwt'); }

  /** Le SuperAdmin est un niveau supérieur à l'Admin : il hérite de tous ses accès (tableau
   *  de bord, configuration, édition des items…), voir isSuperAdmin ci-dessous pour son
   *  privilège exclusif (créer des profils utilisateurs). */
  get isAdmin(): boolean        { return this.role === 'Admin' || this.role === 'SuperAdmin'; }
  get isSuperAdmin(): boolean   { return this.role === 'SuperAdmin'; }
  get isTdm(): boolean          { return this.role === 'TDM'; }
  /** Personnel des bibliothèques (ex-rôle 'Usager', renommé) — accès complet au portail
   *  usager, y compris la consultation de toutes les demandes. */
  get isEmploye(): boolean      { return this.role === 'Employe'; }
  /** Toute personne avec un compte UdeM, sans être membre du personnel — accès limité au
   *  formulaire public de suggestion d'achat (/suggestion-public), rien d'autre. */
  get isUsager(): boolean       { return this.role === 'Usager'; }
  /** Équipe de tri des suggestions publiques. */
  get isTechDoc(): boolean      { return this.role === 'TechDocTri'; }
  /** Rôles du portail usager (/usager) — pour les droits communs (formulaires, "Mes
   *  demandes"...) ; utiliser isEmploye seul pour ce qui est réservé au personnel. */
  get isUsagerSpace(): boolean  { return this.isEmploye || this.isTechDoc; }
  /** Personnel (même liste que ROLES_PERSONNEL du backend). */
  get isPersonnel(): boolean    { return this.isAdmin || this.isTdm || this.isEmploye || this.isTechDoc; }
  /** Accès à la file de tri des suggestions publiques et à son historique (/usager/tri) :
   *  l'équipe TechDoc, plus Admin/SuperAdmin pour la supervision. */
  get canTrier(): boolean       { return this.isTechDoc || this.isAdmin; }

  /** Champs « TechDoc Tri » d'une suggestion (transmise en bibliothèque, notes) : l'équipe de
   *  tri seulement — le SuperAdmin hérite de tous les accès ; lecture seule pour l'Admin. */
  get canSuiviTri(): boolean    { return this.isTechDoc || this.isSuperAdmin; }

  /** Espace de gestion : l'Admin (et le SuperAdmin) et le TDM, qui a les mêmes accès sauf la
   *  création, la modification et la suppression des items (canCreer, canEdit), Processus/Import
   *  et Registres (isAdmin). */
  get isGestion(): boolean      { return this.isAdmin || this.isTdm; }

  /** Création d'un item (« Nouveau » de l'espace de gestion) : Admin seulement ; le TDM
   *  dépose ses demandes dans l'Espace de dépôt, comme le personnel des bibliothèques. */
  get canCreer(): boolean       { return this.isAdmin; }

  /** Modification / suppression d'un item : Admin seulement (le TDM passe par la décision
   *  ACQ et l'onglet TDM – Choix de notice). */
  get canEdit(): boolean        { return this.isAdmin; }

  /** Accès à la page de décision ACQ/TDM (/statut-decision). */
  get canAccessDecision(): boolean { return this.isGestion; }

  /* ── Aperçu « Voir comme » (Admin / SuperAdmin) ──
     Le rôle réel est mis de côté (roleReel) et 'role' prend le rôle simulé : menus, pages et
     gardes de routes (qui lisent tous 'role') suivent sans autre changement. Le jeton (JWT)
     reste celui de l'Admin : le backend applique toujours ses droits réels — l'aperçu montre
     l'interface, il ne retire aucun droit côté serveur.
  ─────────────────────────────────────────────────── */
  static readonly ROLES_APERCU: { role: UserRole; cle: string }[] = [
    { role: 'Employe', cle: 'apercu.role-employe' },
    { role: 'TechDocTri', cle: 'apercu.role-techdoc' },
    { role: 'TDM',     cle: 'apercu.role-tdm' },
  ];

  /** Rôles proposés dans le menu du profil (instance : utilisable dans les gabarits). */
  get rolesApercu() { return AuthService.ROLES_APERCU; }

  /** Rôle réel de la session (différent de `role` pendant un aperçu). */
  get roleReel(): UserRole | null {
    return (sessionStorage.getItem('roleReel') as UserRole | null) ?? this.role;
  }
  get estEnApercu(): boolean { return !!sessionStorage.getItem('roleReel'); }
  get peutVoirComme(): boolean { return this.roleReel === 'Admin' || this.roleReel === 'SuperAdmin'; }

  /** Affiche l'interface comme le rôle choisi, sans changer de compte : le TDM dans l'Espace
   *  de gestion (sa page d'arrivée), les autres dans le portail usager. */
  voirComme(role: UserRole): void {
    if (!this.peutVoirComme || !AuthService.ROLES_APERCU.some(r => r.role === role)) return;
    if (!this.estEnApercu) sessionStorage.setItem('roleReel', this.role as string);
    sessionStorage.setItem('role', role);
    // Rechargement : menus et gardes relisent le rôle.
    window.location.href = role === 'TDM' ? '/accueil' : '/usager';
  }

  /** Fin de l'aperçu : retour au rôle réel et à l'espace de gestion. */
  quitterApercu(): void {
    const reel = sessionStorage.getItem('roleReel');
    if (!reel) return;
    sessionStorage.setItem('role', reel);
    sessionStorage.removeItem('roleReel');
    window.location.href = '/accueil';
  }

  /* ── Connexion simulée (dev uniquement) ──────────
     Passe par le vrai backend (/auth/dev-login, actif seulement hors production —
     voir routes/auth.js) pour obtenir un vrai JWT, comme le ferait Azure AD. Sans ça,
     sessionStorage serait peuplé côté client sans aucun token à envoyer à l'API,
     et tout appel protégé par requireAuth échouerait (401).
  ─────────────────────────────────────────────────── */
  loginWithDevProfile(role: UserRole, popup = false): void {
    const cle: Record<UserRole, string> = {
      SuperAdmin: 'superadmin', Admin: 'admin', TDM: 'acq', TechDocTri: 'techdoc', Employe: 'employe', Usager: 'usager'
    };
    window.location.href = `${this.apiUrl}/auth/dev-login?role=${cle[role]}${popup ? '&popup=1' : ''}`;
  }

  /**
   * Conservé pour la compatibilité avec AuthGuard (login auto si déjà en session).
   * En production ce sera remplacé par la validation du token Azure AD.
   */
  async login(): Promise<Observable<boolean>> {
    return of(this.isLoggedIn).pipe(
      delay(50),
      tap(val => { this.isLoggedIn = val; })
    );
  }

  /* ── Connexion réelle Azure AD (production) ──────
     Redirige vers le backend qui gère le flux OAuth2 avec Azure AD.
  ─────────────────────────────────────────────────── */
  loginWithAzure(popup = false): void {
    window.location.href = `${this.apiUrl}/auth/login${popup ? '?popup=1' : ''}`;
  }

  /* ── Connexion dans une fenêtre contextuelle (formulaire public en <iframe>) ──
     Microsoft refuse d'afficher sa page de connexion dans un iframe : on l'ouvre dans une
     popup (/auth-popup), qui renvoie le token ici par postMessage, ou par BroadcastChannel
     si le lien opener a été coupé en route (politique COOP de Microsoft/du backend — dans
     ce cas popup.closed devient vrai alors que la connexion continue : on ne s'y fie donc
     pas). Résout false seulement si le navigateur bloque la popup ; un nouveau clic pendant
     une connexion en cours ne fait que rouvrir/ramener la popup au premier plan.
  ─────────────────────────────────────────────────── */
  private popupEnCours: Promise<boolean> | null = null;

  loginWithPopup(): Promise<boolean> {
    const popup = window.open('/auth-popup', 'udem-connexion', 'width=520,height=680');
    if (!popup) return Promise.resolve(false);
    if (this.popupEnCours) return this.popupEnCours;

    this.popupEnCours = new Promise<string>(resolve => {
      const canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_POPUP_MESSAGE) : null;
      const terminer = (token: string) => {
        window.removeEventListener('message', surMessage);
        canal?.close();
        resolve(token);
      };
      const surMessage = (event: MessageEvent) => {
        if (event.origin === window.location.origin && event.data?.type === AUTH_POPUP_MESSAGE && event.data.token) {
          terminer(event.data.token);
        }
      };
      window.addEventListener('message', surMessage);
      if (canal) canal.onmessage = event => {
        if (event.data?.type === AUTH_POPUP_MESSAGE && event.data.token) terminer(event.data.token);
      };
    })
      .then(token => firstValueFrom(this.completeAzureLogin(token)))
      .finally(() => { this.popupEnCours = null; });

    return this.popupEnCours;
  }

  /**
   * Appelée par AuthCallbackComponent après la redirection Azure AD (?token=...).
   * Valide le token auprès du backend (/auth/me) et peuple la session.
   */
  completeAzureLogin(token: string): Observable<boolean> {
    sessionStorage.setItem('jwt', token);
    return this.http.get<MeResponse>(`${this.apiUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    }).pipe(
      map(res => {
        if (!res?.success) throw new Error('Échec de récupération du profil');
        const { nom, prenom, email, groupe, role } = res.data;
        sessionStorage.setItem('nomAdmin',      nom);
        sessionStorage.setItem('prenomAdmin',   prenom);
        sessionStorage.setItem('courrielAdmin', email);
        sessionStorage.setItem('groupeAdmin',   groupe);
        sessionStorage.setItem('role',          role);
        this.isLoggedIn = true;
        return true;
      }),
      catchError(() => {
        sessionStorage.clear();
        this.isLoggedIn = false;
        return of(false);
      })
    );
  }

  /* ── Déconnexion (application seulement — ne ferme pas la session Microsoft) ── */
  async logout(sessionExpired = false): Promise<void> {
    // La communauté UdeM n'a accès qu'au formulaire public (souvent embarqué en iframe, où
    // la page /login ne servirait à rien) : on y revient, il redemandera la connexion.
    const retourFormulairePublic = this.isUsager || window.location.pathname.startsWith('/suggestion-public');
    this.isLoggedIn = false;
    sessionStorage.clear();
    // Les autres onglets ouverts se déconnectent aussi (session partagée, voir SessionPartagee.ts).
    annoncerDeconnexion();
    this.clearCookies();
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))));
    window.location.href = retourFormulairePublic
      ? '/suggestion-public'
      : sessionExpired ? '/login?error=session_expired' : '/login';
  }

  /** Supprime tous les cookies du domaine de l'application (nettoyage à la déconnexion). */
  private clearCookies(): void {
    this.document.cookie.split(';').forEach(cookie => {
      const name = cookie.split('=')[0].trim();
      if (!name) return;
      this.document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/`;
    });
  }
}
