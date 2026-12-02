/**
 * Session partagée entre les onglets de l'application.
 *
 * La session (jeton, rôle, profil) est dans sessionStorage, propre à chaque onglet : un lien
 * ouvert dans un nouvel onglet (clic droit, Ctrl+clic sur les actions de Rechercher)
 * démarrait sans session et redemandait la connexion. Au démarrage, un onglet sans session la
 * demande aux autres onglets ouverts de l'application (BroadcastChannel, même origine
 * seulement) et la copie s'il en reçoit une. La session reste en sessionStorage : fermer
 * tous les onglets la termine toujours.
 *
 * Appelé dans main.ts AVANT le démarrage d'Angular, pour que AuthService et AuthGuard voient
 * déjà la session copiée.
 */
const CANAL = 'chaine-achat-session';
/** Attente maximale d'une réponse des autres onglets (aucun onglet ouvert = pas de réponse). */
const ATTENTE_MS = 300;

type Message =
  | { type: 'demande' }
  | { type: 'reponse'; donnees: Record<string, string> }
  | { type: 'deconnexion' };

let canal: BroadcastChannel | null = null;

function ouvrirCanal(): BroadcastChannel | null {
  if (canal) return canal;
  try { canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CANAL) : null; } catch { canal = null; }
  return canal;
}

function aUneSession(): boolean {
  try { return !!sessionStorage.getItem('jwt') && !!sessionStorage.getItem('role'); } catch { return false; }
}

function contenuSession(): Record<string, string> {
  const donnees: Record<string, string> = {};
  for (let i = 0; i < sessionStorage.length; i++) {
    const cle = sessionStorage.key(i);
    if (cle) donnees[cle] = sessionStorage.getItem(cle) ?? '';
  }
  return donnees;
}

/** Écoute permanente : répond aux nouveaux onglets, suit les déconnexions. */
function ecouter(c: BroadcastChannel): void {
  c.addEventListener('message', (e: MessageEvent<Message>) => {
    const m = e.data;
    if (m?.type === 'demande' && aUneSession()) {
      c.postMessage({ type: 'reponse', donnees: contenuSession() } as Message);
    } else if (m?.type === 'deconnexion' && aUneSession()) {
      // Déconnexion dans un autre onglet : celui-ci ne doit pas rester connecté ni pouvoir
      // redonner la session à un nouvel onglet.
      sessionStorage.clear();
      window.location.href = '/login';
    }
  });
}

/** À attendre avant le démarrage d'Angular. Ne bloque jamais plus de ATTENTE_MS. */
export function recupererSessionPartagee(): Promise<void> {
  const c = ouvrirCanal();
  if (!c) return Promise.resolve();
  ecouter(c);

  // Retour de la connexion Azure (?token=…) : la nouvelle session ne doit pas être remplacée.
  if (aUneSession() || window.location.pathname.startsWith('/auth-callback')) return Promise.resolve();

  return new Promise<void>(resolve => {
    const fin = setTimeout(() => { c.removeEventListener('message', surReponse); resolve(); }, ATTENTE_MS);
    function surReponse(e: MessageEvent<Message>): void {
      const m = e.data;
      if (m?.type !== 'reponse' || aUneSession()) return;
      try {
        for (const [cle, valeur] of Object.entries(m.donnees || {})) sessionStorage.setItem(cle, valeur);
      } catch { /* stockage indisponible : connexion demandée comme avant */ }
      clearTimeout(fin);
      c!.removeEventListener('message', surReponse);
      resolve();
    }
    c.addEventListener('message', surReponse);
    c.postMessage({ type: 'demande' } as Message);
  });
}

/** Déconnexion : les autres onglets ouverts se déconnectent aussi. */
export function annoncerDeconnexion(): void {
  try { ouvrirCanal()?.postMessage({ type: 'deconnexion' } as Message); } catch { /* sans effet */ }
}
