// Sauvegarde automatique : le téléphone chiffre l'état et l'enregistre dans la branche « data »
// du dépôt Gamelle, avec une clé GitHub limitée à ce dépôt. Rien n'est lisible sans la clé de chiffrement,
// qui ne quitte le téléphone que dans le fichier-clé, lui-même verrouillé par le code à 6 chiffres.
import * as K from './crypto.js';
import { GitHub } from './github.js';
import * as S from './store.js';

export const CFG = { owner: 'hichamAbd', repo: 'Gamelle', branch: 'data', file: 'gamelle.json' };
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Gamelle sauvegarde',
  description: 'Permet à l’appli Gamelle de mon téléphone d’enregistrer ses données chiffrées dans le dépôt Gamelle.',
  target_name: CFG.owner,
  expires_in: '366',
  contents: 'write',
}).toString();
export const KEYFILE_NAME = 'gamelle-fichier-cle.json';

const LS = 'gamelle:sync'; // { token, key, sha, dirty, at, error }
let st = read();
let timer = null;
let busy = false;
let again = false;
let listener = () => {};

function read() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
function persist() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) { /* plein */ } }
const gh = (token = st.token) => new GitHub({ token, owner: CFG.owner, repo: CFG.repo, branch: CFG.branch });

export function onChange(fn) { listener = fn; }
const notify = (evt) => { try { listener(evt); } catch (e) { /* l'affichage ne doit pas casser la sauvegarde */ } };

export const isOn = () => !!(st.token && st.key);
export const status = () => ({ on: isOn(), dirty: !!st.dirty, at: st.at || 0, error: st.error || null, busy });

function errorKind(e) {
  if (!e) return 'other';
  if (e.status === 0) return 'offline';
  if (e.status === 401) return 'auth';
  if (e.status === 403) return 'denied';
  if (e.status === 404) return 'repo';
  if (e.name === 'OperationError' || e.message === 'format') return 'key';
  return 'other';
}

async function seal(key = st.key) {
  return JSON.stringify(await K.encryptWith(key, { app: 'gamelle', state: S.state }, K.CTX.state));
}
async function unseal(text, key = st.key) {
  const data = await K.decryptWith(key, JSON.parse(text), K.CTX.state);
  if (!data || data.app !== 'gamelle' || !data.state) throw new Error('format');
  return data.state;
}

// Appelé après chaque enregistrement local : on attend un peu pour regrouper les changements.
export function changed() {
  if (!isOn()) return;
  st.dirty = true;
  persist();
  clearTimeout(timer);
  timer = setTimeout(push, 2500);
  notify('status');
}

export async function push() {
  clearTimeout(timer);
  if (!isOn() || !st.dirty) return;
  if (busy) { again = true; return; }
  busy = true;
  try {
    for (let i = 0; i < 3; i++) {
      try {
        st.sha = await gh().writeFile(CFG.file, await seal(), st.sha);
        st.dirty = false; st.at = Date.now(); st.error = null;
        break;
      } catch (e) {
        // Un autre appareil a écrit entre-temps : on garde la version la plus récente.
        if (e.status === 409 && (await reconcile())) continue;
        if (e.status === 409) break;
        throw e;
      }
    }
  } catch (e) {
    st.error = errorKind(e);
  }
  busy = false;
  persist();
  notify('status');
  if (again) { again = false; if (st.dirty) push(); }
}

// Renvoie true s'il faut réessayer d'écrire (la version locale est la plus récente).
async function reconcile() {
  const f = await gh().readFile(CFG.file);
  if (!f) { st.sha = null; return true; }
  const remote = await unseal(f.text);
  if ((remote.updatedAt || 0) > (S.state.updatedAt || 0)) {
    S.replaceState(remote, { silent: true });
    st.sha = f.sha; st.dirty = false; st.at = Date.now();
    notify('remote');
    return false;
  }
  st.sha = f.sha;
  return true;
}

// À l'ouverture et au retour dans l'appli : récupère ce qui a pu changer ailleurs.
export async function pull() {
  if (!isOn() || busy) return;
  busy = true;
  try {
    const f = await gh().readFile(CFG.file);
    if (!f) {
      st.sha = null; st.dirty = true; // fichier effacé sur GitHub : on le recrée
    } else if (f.sha !== st.sha) {
      const remote = await unseal(f.text);
      if (!st.dirty || (remote.updatedAt || 0) > (S.state.updatedAt || 0)) {
        S.replaceState(remote, { silent: true });
        st.dirty = false;
        notify('remote');
      }
      st.sha = f.sha;
      st.at = Date.now();
    }
    st.error = null;
  } catch (e) {
    st.error = errorKind(e);
  }
  busy = false;
  persist();
  notify('status');
  if (st.dirty && st.error !== 'auth') push();
}

// ---------- Mise en place ----------

// Vérifie la clé GitHub et regarde si une sauvegarde existe déjà. Renvoie { text, sha } ou null.
export async function probe(token) {
  const g = gh(token);
  await g.check();
  return g.readFile(CFG.file);
}

// Nouvelle sauvegarde (ou remplacement d'une ancienne si replaceSha est donné).
export async function startFresh(token, replaceSha) {
  const key = K.newKey();
  const sha = await gh(token).writeFile(CFG.file, await seal(key), replaceSha || null, 'Première sauvegarde');
  st = { token, key, sha, dirty: false, at: Date.now(), error: null };
  persist();
  notify('status');
}

// Récupère tout sur un nouveau téléphone : fichier-clé + code, puis les données de GitHub.
export async function restore(token, keyFileText, pin, remoteFile) {
  let doc;
  try { doc = JSON.parse(keyFileText); } catch (e) { throw new Error('file'); }
  if (!doc || doc.app !== 'gamelle' || doc.kind !== 'cle' || !doc.key) throw new Error('file');
  const { key } = await K.decryptWithPin(pin, doc.key, K.CTX.keyFile);
  const remote = await unseal(remoteFile.text, key);
  S.replaceState(remote, { silent: true });
  st = { token, key, sha: remoteFile.sha, dirty: true, at: Date.now(), error: null };
  persist();
  notify('remote');
  push(); // vérifie au passage que la clé GitHub peut écrire
}

export async function keyFile(pin) {
  const key = await K.encryptWithPin(pin, { key: st.key }, K.CTX.keyFile);
  return JSON.stringify({ app: 'gamelle', kind: 'cle', saved: new Date().toISOString(), key });
}

// Nouvelle clé GitHub (l'ancienne a expiré) : on vérifie en écrivant tout de suite.
export async function changeToken(token) {
  const old = st.token;
  st.token = token; st.dirty = true; st.error = null;
  await push();
  if (st.error === 'auth' || st.error === 'denied' || st.error === 'repo') {
    const err = st.error;
    st.token = old; st.error = err; persist();
    throw Object.assign(new Error(err), { kind: err });
  }
}

export function stop() {
  clearTimeout(timer);
  st = {};
  persist();
  notify('status');
}
