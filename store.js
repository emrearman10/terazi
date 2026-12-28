// Tüm veri tek bir nesne olarak telefonun IndexedDB'sinde durur.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('terazi', 1);   // eski ad: değişirse kayıtlar kaybolur
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db;
async function run(mode, fn) {
  db ??= await open();
  return new Promise((ok, no) => {
    const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error);
  });
}
export const EMPTY = { v: 1, profile: null, foods: [], log: [], acts: [], watch: {}, weights: {}, program: [], sessions: [], draft: null, lastBackup: null };
export const load = async () => ({ ...structuredClone(EMPTY), ...(await run('readonly', s => s.get('state'))) });
export const save = state => run('readwrite', s => s.put(state, 'state'));

export function validBackup(x) {
  return x && x.v === 1 && ['foods', 'log', 'acts', 'program', 'sessions'].every(k => Array.isArray(x[k])) && x.weights && typeof x.weights === 'object';
}
