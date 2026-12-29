// Optional cloud sync backed by Supabase (free Postgres + Auth + RLS).
// Local IndexedDB remains the primary store so PeakPrep still works fully offline.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';
import * as P from './progress.js';

const TABLE = 'peakprep_saves';
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

let client = null, user = null, status = 'idle', lastSync = null, error = '';
let inflight = false, queued = false, queuedForce = false, timer = null;
const removedMistakes = new Set();
let onStatus = () => {}, onData = () => {}, isBusy = () => false;

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const getState = () => ({ configured: isConfigured(), user, status, lastSync, error });

const emit = (nextStatus, nextError = '') => {
  status = nextStatus;
  error = nextError;
  onStatus(getState());
};

async function getClient() {
  if (client) return client;
  const { createClient } = await import(CDN);
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}

export async function init(opts = {}) {
  onStatus = opts.onStatus || (() => {});
  onData = opts.onData || (() => {});
  isBusy = opts.isBusy || (() => false);
  if (!isConfigured()) return;

  try {
    const sb = await getClient();
    const { data } = await sb.auth.getSession();
    user = data.session?.user || null;
    if (location.search.includes('code=')) {
      const url = new URL(location.href);
      url.searchParams.delete('code');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    sb.auth.onAuthStateChange((event, session) => {
      const prevId = user?.id;
      user = session?.user || null;
      if (user && user.id !== prevId && event !== 'INITIAL_SESSION') syncNow();
      else emit(user ? 'ready' : 'idle');
    });
    window.addEventListener('online', () => { if (user) syncNow(); });
    if (user) await syncNow();
    else emit('idle');
  } catch (e) {
    emit('offline', e?.message || 'Could not reach cloud sync.');
  }
}

export async function signIn(email, password) {
  const sb = await getClient();
  emit('syncing');
  const { data, error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (err) { emit('error', err.message); throw err; }
  user = data.user;
  await syncNow();
  return user;
}

export async function signUp(email, password) {
  const sb = await getClient();
  emit('syncing');
  const { data, error: err } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: location.origin + location.pathname + '#me' },
  });
  if (err) { emit('error', err.message); throw err; }
  user = data.session?.user || null;
  if (user) { await syncNow(); return { confirmed: true, user }; }
  emit('idle');
  return { confirmed: false, user: null };
}

export async function signOut() {
  if (!client) return;
  clearTimeout(timer); timer = null;
  const { error: err } = await client.auth.signOut();
  if (err) { emit('error', err.message); throw err; }
  user = null; lastSync = null;
  emit('idle');
}

// Pull remote row, merge offline progress from both devices, apply locally, and upsert back.
// Use forcePush=true after intentional destructive actions (Erase everything, Restore backup, Delete story).
export async function syncNow({ forcePush = false } = {}) {
  if (!isConfigured() || !user) return false;
  if (!navigator.onLine) { emit('offline'); return false; }
  if (inflight) { queued = true; queuedForce ||= forcePush; return false; }

  inflight = true;
  emit('syncing');
  try {
    const sb = await getClient();
    const local = await P.exportAll();
    let finalSnap = local;
    let changedLocal = false;

    if (!forcePush) {
      const { data: row, error: readErr } = await sb.from(TABLE).select('payload').eq('user_id', user.id).maybeSingle();
      if (readErr) throw readErr;
      if (row?.payload) {
        const before = JSON.stringify({ profile: local.profile, runs: local.runs, mistakes: local.mistakes });
        finalSnap = P.mergeSnapshots(local, row.payload);
        if (removedMistakes.size) finalSnap.mistakes = finalSnap.mistakes.filter(m => !removedMistakes.has(m.id));
        const after = JSON.stringify({ profile: finalSnap.profile, runs: finalSnap.runs, mistakes: finalSnap.mistakes });
        if (after !== before) {
          await P.applySnapshot(finalSnap);
          changedLocal = true;
        }
      }
    }

    const { error: writeErr } = await sb.from(TABLE).upsert(
      { user_id: user.id, payload: finalSnap, updated_at: new Date(finalSnap.updatedAt).toISOString() },
      { onConflict: 'user_id' },
    );
    if (writeErr) throw writeErr;

    removedMistakes.clear();
    lastSync = Date.now();
    emit('synced');
    if (changedLocal) onData();
    return true;
  } catch (e) {
    emit(navigator.onLine ? 'error' : 'offline', e?.message || 'Sync failed.');
    return false;
  } finally {
    inflight = false;
    if (queued) {
      const nextForce = queuedForce;
      queued = false; queuedForce = false;
      syncNow({ forcePush: nextForce });
    }
  }
}

export function schedulePush({ immediate = false, forcePush = false, removedMistake = null } = {}) {
  if (removedMistake) removedMistakes.add(removedMistake);
  if (!isConfigured() || !user) return;
  if (forcePush) queuedForce = true;
  clearTimeout(timer);
  if (immediate || forcePush) {
    const fp = forcePush || queuedForce;
    queuedForce = false;
    syncNow({ forcePush: fp });
    return;
  }
  if (isBusy()) return; // wait until the current timed game finishes
  timer = setTimeout(() => { timer = null; syncNow(); }, 1500);
}
