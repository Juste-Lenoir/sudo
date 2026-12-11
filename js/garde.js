// Protection de la progression : rien ne doit se perdre quand l'app est mise à jour.
// 1. On demande au navigateur un stockage « persistant » (il ne le videra pas pour faire de la place).
// 2. Une copie des ateliers et des vérifications est faite chaque jour à la première ouverture,
//    dans une base séparée (les 5 dernières sont gardées). On peut la restaurer depuis Réglages.
// 3. Les ateliers créés avec une ancienne version sont complétés (champs manquants), jamais effacés.
import { dbAll, put } from './store.js';

const DB = 'sudo-copies', STORE = 'copies', GARDER = 5;
const QUOI = ['ateliers', 'verifs'];

function ouvrir() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function faire(mode, fn) {
  const d = await ouvrir();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); res(out instanceof IDBRequest ? out.result : out); };
    t.onerror = () => { d.close(); rej(t.error); };
  });
}

// Liste des copies, la plus récente d'abord (sans leur contenu).
export async function copies() {
  const all = await faire('readonly', s => s.getAll());
  return all.sort((a, b) => b.date - a.date).map(c => ({ id: c.id, date: c.date, n: (c.data.ateliers || []).length }));
}

export async function copier() {
  const data = {};
  for (const s of QUOI) data[s] = await dbAll(s);
  if (!data.ateliers.length) return;
  const id = new Date().toLocaleDateString('sv-SE');
  await faire('readwrite', s => s.put({ id, date: Date.now(), data }));
  const list = await copies();
  for (const c of list.slice(GARDER)) await faire('readwrite', s => s.delete(c.id));
}

// Remet les ateliers de la copie. Ceux qui existent déjà sont remplacés par la version copiée,
// ceux créés depuis sont gardés.
export async function restaurer(id) {
  const c = await faire('readonly', s => s.get(id));
  if (!c) throw new Error('Copie introuvable.');
  let n = 0;
  for (const s of QUOI) for (const r of c.data[s] || []) { await put(s, r); if (s === 'ateliers') n++; }
  return n;
}

// Ateliers d'une ancienne version : on ajoute ce qui manque, sans rien retirer.
async function completer() {
  for (const at of await dbAll('ateliers')) {
    let change = false;
    for (const k of ['chat', 'steps', 'clarifs', 'photos']) if (!Array.isArray(at[k])) { at[k] = []; change = true; }
    for (const s of at.steps) {
      for (const k of ['faire', 'releves', 'commandes']) if (!Array.isArray(s[k])) { s[k] = []; change = true; }
      s.faire = s.faire.map(f => { if (typeof f === 'string') { change = true; return { t: f, done: !!s.done }; } return f; });
    }
    if (change) await put('ateliers', at);
  }
}

export async function proteger() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* navigateur sans cette option */ }
  try { await completer(); } catch (e) { console.warn('sudo : mise à niveau des ateliers', e); }
  try {
    const today = new Date().toLocaleDateString('sv-SE');
    const list = await copies();
    if (list[0]?.id !== today) await copier();
  } catch (e) { console.warn('sudo : copie quotidienne', e); }
}
