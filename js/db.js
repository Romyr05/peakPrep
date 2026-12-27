// The local database: IndexedDB, which is built into every browser. Three stores:
//   profile  - one record ("me") with EXP, streak, stats, stories
//   runs     - one row per finished session
//   mistakes - one row per missed reasoning question, removed when you win the rematch
let db = null;

const done = req => new Promise((ok, bad) => { req.onsuccess = () => ok(req.result); req.onerror = () => bad(req.error); });

// Resolves false when the browser blocks storage (some private windows), so the app can warn instead of losing data silently.
export async function open() {
  try {
    const req = indexedDB.open('peakprep', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('profile');
      req.result.createObjectStore('runs', { autoIncrement: true });
      req.result.createObjectStore('mistakes', { keyPath: 'id' });
    };
    db = await done(req);
    navigator.storage?.persist?.(); // ask the browser not to evict us when disk space runs low
    return true;
  } catch { return false; }
}

let failed = () => {};
export const onFail = fn => { failed = fn; };
const store = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);
async function write(name, fn) {
  if (!db) return;
  try { await done(fn(store(name, 'readwrite'))); } catch (e) { failed(e); }
}

export const loadProfile = async () => (db ? done(store('profile').get('me')) : undefined);
export const saveProfile = p => write('profile', s => s.put(p, 'me'));
export const addRun = r => write('runs', s => s.add(r));
export const runs = async () => (db ? done(store('runs').getAll()) : []);
export const addMistake = m => write('mistakes', s => s.put(m));
export const delMistake = id => write('mistakes', s => s.delete(id));
export const mistakes = async () => (db ? done(store('mistakes').getAll()) : []);

// Replace everything in one transaction: if any part fails, nothing changes.
export function replaceAll({ profile, runs, mistakes }) {
  if (!db) return Promise.reject(new Error('no database'));
  return new Promise((ok, bad) => {
    const tx = db.transaction(['profile', 'runs', 'mistakes'], 'readwrite');
    tx.oncomplete = ok; tx.onerror = tx.onabort = () => bad(tx.error);
    tx.objectStore('profile').put(profile, 'me');
    for (const [name, rows] of [['runs', runs], ['mistakes', mistakes]]) {
      const s = tx.objectStore(name); s.clear(); rows.forEach(r => s.add(r));
    }
  });
}
