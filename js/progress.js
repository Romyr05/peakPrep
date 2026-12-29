// EXP, streaks, daily quests, camps and badges. No DOM: messages go out through notify().
import * as db from './db.js';
import { seeded, shuffle, dotsAt, SERIES_AT } from './engine.js';
import { FAC } from './content.js';
import { BANK, byId } from './questions.js';

const LEGACY = 'peakprep.v1'; // the old site's localStorage key
export const MODS = [['digit', 'Digit', 'digit'], ['switch', 'Switch', 'switch'], ['grid', 'Grid memory', 'grid'], ['spatial', 'Grid tasks', 'grid'], ['num', 'Numerical', 'reasoning'], ['logic', 'Logical', 'reasoning'], ['verbal', 'Verbal', 'reasoning'], ['fig', 'Figural', 'reasoning']];
const REASONING = Object.keys(BANK);

export const blank = () => ({ xp: 0, days: {}, streak: 0, bestStreak: 0, last: null, freezes: 0, badges: {}, camps: {}, stats: {}, hist: {}, stories: [], flash: 0, sjt: 0, peak: { sec: 0, a: {}, done: 0 }, combo: 0, maxCombo: 0, mocks: { full: 0, sprint: 0, best: 0, passed: 0 }, pb: {}, today: { d: '', n: {}, claimed: [] } });
export let S = blank();

let notify = () => {}, changed = () => {};
export const onNotify = fn => { notify = fn; };
export const onChange = fn => { changed = fn; };
export const save = () => { db.saveProfile(S); changed(); };
export const resolveMistake = id => { db.delMistake(id); changed({ removedMistake: id }); };

/* ---------- loading, old saves and backups ---------- */
const num = v => (Number.isFinite(v) && v >= 0 ? v : 0);
const str = v => (typeof v === 'string' ? v.slice(0, 5000) : '');
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
const obj = v => (v && typeof v === 'object' ? v : {});

// Rebuild a save from known fields only. A backup file is outside input and its values end up in the page.
export function clean(raw) {
  const d = obj(raw), out = blank();
  for (const k of ['xp', 'streak', 'bestStreak', 'freezes', 'flash', 'sjt', 'combo', 'maxCombo']) out[k] = num(d[k]);
  out.last = isDay(d.last) ? d.last : null;
  for (const [k, v] of Object.entries(obj(d.days))) if (isDay(k)) out.days[k] = num(v);
  for (const [id] of BADGES) if (isDay(obj(d.badges)[id])) out.badges[id] = d.badges[id];
  for (const [id] of CAMPS) if (isDay(obj(d.camps)[id])) out.camps[id] = d.camps[id];
  for (const [m] of MODS) {
    const s = obj(d.stats)[m], h = obj(d.hist)[m];
    if (s) out.stats[m] = { n: num(s.n), c: num(s.c), best: num(s.best) };
    if (Array.isArray(h)) out.hist[m] = h.slice(-30).map(x => (x ? 1 : 0));
  }
  if (Array.isArray(d.stories)) out.stories = d.stories.map(obj).map(s => ({ t: str(s.t), c: str(s.c), a: str(s.a), r: str(s.r), f: (Array.isArray(s.f) ? s.f : []).filter(f => Object.hasOwn(FAC, f)) }));
  for (const k in out.mocks) out.mocks[k] = num(obj(d.mocks)[k]);
  for (const k of ['digit', 'switch', 'grid-mirror', 'grid-rotate', 'grid-combine']) if (num(obj(d.pb)[k])) out.pb[k] = d.pb[k];
  const p = obj(d.peak);
  out.peak = { sec: Math.min(4, Math.floor(num(p.sec))), done: num(p.done), a: {} };
  for (const [k, v] of Object.entries(obj(p.a))) if (/^\d+$/.test(k) && [1, 2, 3, 4].includes(v)) out.peak.a[k] = v;
  const t = obj(d.today);
  if (isDay(t.d)) { out.today.d = t.d; for (const q of QUESTS) { if (num(obj(t.n)[q.key])) out.today.n[q.key] = t.n[q.key]; if (Array.isArray(t.claimed) && t.claimed.includes(q.key)) out.today.claimed.push(q.key); } }
  return out;
}

const legacySave = () => { try { return JSON.parse(localStorage.getItem(LEGACY)); } catch { return null; } };
// First visit after the redesign: copy the old save in. The old key is left alone as a safety net.
export async function load() {
  const saved = await db.loadProfile(), old = saved ? null : legacySave();
  S = clean(saved || old);
  if (old) { settle(true); save(); notify('Your progress from the old PeakPrep is here.'); }
}
export const exportAll = async () => ({ app: 'peakprep', v: 2, updatedAt: Date.now(), profile: S, runs: await db.runs(), mistakes: await db.mistakes() });

const RUN_NAMES = ['Digit', 'Switch', 'Grid mirror', 'Grid rotation', 'Grid combine', 'Grid mixed', 'Reasoning', 'Rematch', 'Shuffle', 'Full mock', 'Sprint mock'];
const cleanRuns = arr => (Array.isArray(arr) ? arr : []).filter(r => RUN_NAMES.includes(r?.name)).map(r => ({ t: num(r.t), name: r.name, timed: !!r.timed, c: num(r.c), n: num(r.n), L: num(r.L), xp: num(r.xp) }));
const cleanMistakes = arr => {
  const map = new Map();
  for (const m of (Array.isArray(arr) ? arr : [])) {
    const id = str(m?.id);
    if (/^\w+\.\d+\.\d+$/.test(id) && byId(id)) map.set(id, Math.max(map.get(id) || 0, num(m?.t)));
  }
  return [...map.entries()].map(([id, t]) => ({ id, t }));
};
export function cleanSnapshot(raw) {
  const d = obj(raw);
  const prof = d.app === 'peakprep' ? d.profile : d;
  if (!Number.isFinite(prof?.xp)) throw new Error('not a PeakPrep backup');
  return { app: 'peakprep', v: 2, updatedAt: num(d.updatedAt), profile: clean(prof), runs: cleanRuns(d.runs), mistakes: cleanMistakes(d.mistakes) };
}
// Combine local and remote saves without losing progress made offline on either device.
export function mergeSnapshots(localRaw, remoteRaw) {
  const a = cleanSnapshot(localRaw), b = cleanSnapshot(remoteRaw);
  const newer = a.updatedAt >= b.updatedAt ? a : b, older = newer === a ? b : a;
  const ap = a.profile, bp = b.profile, np = newer.profile, op = older.profile;
  const out = blank();

  for (const d of new Set([...Object.keys(ap.days), ...Object.keys(bp.days)])) out.days[d] = Math.max(ap.days[d] || 0, bp.days[d] || 0);
  const daySum = Object.values(out.days).reduce((s, v) => s + v, 0);
  out.xp = Math.max(ap.xp, bp.xp, daySum);

  for (const k of ['bestStreak', 'flash', 'sjt', 'maxCombo']) out[k] = Math.max(ap[k], bp[k]);
  const aLast = ap.last || '', bLast = bp.last || '';
  const streakSrc = aLast !== bLast ? (aLast > bLast ? ap : bp) : (ap.streak !== bp.streak ? (ap.streak > bp.streak ? ap : bp) : np);
  out.last = streakSrc.last; out.streak = streakSrc.streak; out.freezes = streakSrc.freezes; out.combo = streakSrc.combo;

  const unionDate = (x, y) => {
    const res = {};
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) res[k] = x[k] && y[k] ? (x[k] < y[k] ? x[k] : y[k]) : (x[k] || y[k]);
    return res;
  };
  out.badges = unionDate(ap.badges, bp.badges);
  out.camps = unionDate(ap.camps, bp.camps);

  for (const [m] of MODS) {
    const sa = ap.stats[m], sb = bp.stats[m];
    if (sa || sb) {
      const n = Math.max(sa?.n || 0, sb?.n || 0);
      out.stats[m] = { n, c: Math.min(n, Math.max(sa?.c || 0, sb?.c || 0)), best: Math.max(sa?.best || 0, sb?.best || 0) };
      const ha = ap.hist[m], hb = bp.hist[m];
      const pickHist = (sa?.n || 0) !== (sb?.n || 0) ? ((sa?.n || 0) > (sb?.n || 0) ? ha : hb) : (np.hist[m] || op.hist[m]);
      if (Array.isArray(pickHist)) out.hist[m] = pickHist.slice(-30);
    }
  }

  for (const k of Object.keys(out.mocks)) out.mocks[k] = Math.max(ap.mocks[k], bp.mocks[k]);
  for (const k of ['digit', 'switch', 'grid-mirror', 'grid-rotate', 'grid-combine']) {
    const v = Math.max(ap.pb[k] || 0, bp.pb[k] || 0);
    if (v) out.pb[k] = v;
  }

  const pkA = ap.peak, pkB = bp.peak;
  const pkPick = pkA.done !== pkB.done ? (pkA.done > pkB.done ? pkA : pkB) : pkA.sec !== pkB.sec ? (pkA.sec > pkB.sec ? pkA : pkB) : np.peak;
  out.peak = { sec: pkPick.sec, done: Math.max(pkA.done, pkB.done), a: pkA.sec === pkB.sec ? { ...op.peak.a, ...np.peak.a } : { ...pkPick.a } };

  if (ap.today.d && ap.today.d === bp.today.d) {
    out.today.d = ap.today.d;
    for (const k of new Set([...Object.keys(ap.today.n), ...Object.keys(bp.today.n)])) out.today.n[k] = Math.max(ap.today.n[k] || 0, bp.today.n[k] || 0);
    out.today.claimed = [...new Set([...ap.today.claimed, ...bp.today.claimed])];
  } else {
    const tPick = (ap.today.d || '') >= (bp.today.d || '') ? ap.today : bp.today;
    out.today = { d: tPick.d, n: { ...tPick.n }, claimed: [...tPick.claimed] };
  }

  const seenStories = new Set();
  for (const s of [...np.stories, ...op.stories]) {
    const key = `${s.t.toLowerCase()}\0${s.a.toLowerCase()}`;
    if (!seenStories.has(key)) { seenStories.add(key); out.stories.push({ ...s, f: [...s.f] }); }
  }

  const runMap = new Map();
  for (const r of [...a.runs, ...b.runs]) runMap.set(`${r.t}|${r.name}|${r.c}|${r.n}|${r.xp}`, r);
  const runs = [...runMap.values()].sort((x, y) => x.t - y.t).slice(-500);

  const misMap = new Map();
  for (const m of [...a.mistakes, ...b.mistakes]) misMap.set(m.id, Math.max(misMap.get(m.id) || 0, m.t));
  const mistakes = [...misMap.entries()].map(([id, t]) => ({ id, t }));

  return { app: 'peakprep', v: 2, updatedAt: Math.max(a.updatedAt, b.updatedAt, Date.now()), profile: out, runs, mistakes };
}
export async function applySnapshot(snap) {
  const cleanSnap = cleanSnapshot(snap);
  await db.replaceAll({ profile: cleanSnap.profile, runs: cleanSnap.runs, mistakes: cleanSnap.mistakes });
  S = cleanSnap.profile;
  return cleanSnap;
}
// Accepts a new backup file or a code copied from the old site.
export async function importAll(text) {
  text = text.trim();
  const d = JSON.parse(text.startsWith('{') ? text : new TextDecoder().decode(Uint8Array.from(atob(text), c => c.charCodeAt(0))));
  await applySnapshot(d);
}
export async function reset() { await db.replaceAll({ profile: blank(), runs: [], mistakes: [] }); S = blank(); }

/* ---------- levels and streak ---------- */
const TITLES = ['Rookie', 'Applicant', 'Screened', 'Shortlisted', 'Interviewee', 'Analyst', 'Strategist', 'Brand Builder', 'Category Lead', 'Market Leader', 'Peak Performer', 'Legend'];
export const title = L => TITLES[Math.min(L, TITLES.length) - 1];
export function level(xp) { let L = 1, need = 100; while (xp >= need) { xp -= need; L++; need = 100 + 50 * (L - 1); } return { L, into: xp, need }; }

export const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysSince = d => Math.round((Date.parse(dayStr()) - Date.parse(d)) / 864e5);
export function streak() {
  if (!S.last) return 0;
  const gap = daysSince(S.last);
  return gap <= 1 || (gap === 2 && S.freezes > 0) ? S.streak : 0;
}
function touchDay() {
  const t = dayStr();
  if (S.last === t) return;
  const gap = S.last ? daysSince(S.last) : 99;
  if (gap === 2 && S.freezes > 0) { S.freezes--; S.streak++; notify('Streak freeze used. Your streak survived.'); }
  else S.streak = gap <= 1 ? S.streak + 1 : 1;
  S.last = t;
  if (S.streak % 7 === 0 && S.freezes < 2) { S.freezes++; notify('7 days in a row. You earned a streak freeze.'); }
  S.bestStreak = Math.max(S.bestStreak, S.streak);
}
export function addXP(n) {
  if (n <= 0) return 0;
  const before = level(S.xp).L, t = dayStr();
  S.xp += n; S.days[t] = (S.days[t] || 0) + n; touchDay();
  const now = level(S.xp).L;
  if (now > before) notify(`Level ${now}: ${title(now)}`, 'big');
  return n;
}

/* ---------- answers ---------- */
// Count one scored answer and return the EXP it earned.
export function record(mod, ok, lv, base) {
  const s = S.stats[mod] ||= { n: 0, c: 0, best: 0 }, h = S.hist[mod] ||= [];
  s.n++; h.push(ok ? 1 : 0); if (h.length > 30) h.shift();
  let xp = 0;
  if (ok) {
    s.c++; s.best = Math.max(s.best, lv); S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
    xp = addXP(Math.round((base + lv * 2) * (1 + Math.min(S.combo, 10) * 0.05)));
    count(REASONING.includes(mod) ? 'reasoning' : mod);
  } else S.combo = 0;
  settle(); save();
  return xp;
}
// Things without a right answer (scenarios, stories, interview drills): same EXP whatever you chose.
export function practised(key, xp) { addXP(xp); count(key); settle(); save(); }

export const recent = m => { const h = S.hist[m]; return h?.length ? h.reduce((a, b) => a + b, 0) / h.length : null; };
export const accuracy = () => { let n = 0, c = 0; for (const [m] of MODS) { n += S.stats[m]?.n || 0; c += S.stats[m]?.c || 0; } return n ? c / n : null; };
const reasoningRecent = () => { const h = REASONING.flatMap(m => S.hist[m] || []); return { n: h.length, acc: h.reduce((a, b) => a + b, 0) / (h.length || 1) }; };

/* ---------- daily quests ---------- */
export const QUESTS = [
  { set: 0, key: 'digit', n: 8, text: 'Solve 8 Digit equations', go: 'digit' },
  { set: 0, key: 'switch', n: 8, text: 'Solve 8 Switch puzzles', go: 'switch' },
  { set: 0, key: 'grid', n: 3, text: 'Recall 3 Grid sequences perfectly', go: 'grid' },
  { set: 1, key: 'reasoning', n: 8, text: 'Get 8 reasoning questions right', go: 'reasoning' },
  { set: 1, key: 'spatial', n: 15, text: 'Get 15 Grid tasks right', go: 'grid' },
  { set: 1, key: 'shuffle', n: 4, text: 'Play 4 rounds of Shuffle', go: 'shuffle' },
  { set: 2, key: 'flash', n: 1, text: 'Answer 1 interview question out loud', go: 'interview' },
  { set: 2, key: 'sjt', n: 3, text: 'Think through 3 PEAK scenarios', go: 'peak' },
];
const QUEST_XP = 30, ALL_XP = 50;
export function today() { const d = dayStr(); if (S.today.d !== d) S.today = { d, n: {}, claimed: [] }; return S.today; }
// One quest from each set, the same three all day because the date is the seed.
export const quests = () => { const seed = +dayStr().replaceAll('-', ''); return seeded(seed, () => [0, 1, 2].map(k => shuffle(QUESTS.filter(q => q.set === k))[0])); };
export function count(key) { const t = today(); t.n[key] = (t.n[key] || 0) + 1; }

/* ---------- camps: skill goals, not grind. The bars are ours; P&G publishes none. ---------- */
const best = m => S.stats[m]?.best || 0;
export const CAMPS = [
  ['base', 'Base camp', 'Get one right answer in each of Digit, Switch and Grid.', 'train', 'Pick a game', () => ['digit', 'switch', 'grid'].every(m => S.stats[m]?.c > 0)],
  ['ridge', 'Number ridge', 'Solve a Digit equation at level 6: four gaps with multiplication.', 'digit', 'Train Digit', () => best('digit') >= 6],
  ['bend', 'The switchback', `Solve a Switch puzzle at level ${SERIES_AT}: two branches in series.`, 'switch', 'Train Switch', () => best('switch') >= SERIES_AT],
  ['pass', 'Memory pass', 'Recall 4 dots in the right order in Grid.', 'grid', 'Train Grid', () => dotsAt(best('grid')) >= 4],
  ['shelf', 'Reason shelf', 'Hold 70% over your recent reasoning questions, with at least 20 answered.', 'reasoning', 'Train reasoning', () => { const r = reasoningRecent(); return r.n >= 20 && r.acc >= 0.7; }],
  ['story', 'Story hut', 'Finish a PEAK rehearsal and save 3 interview stories.', 'peak', 'Rehearse PEAK', () => S.peak.done > 0 && S.stories.length >= 3],
  ['high', 'High camp', 'Finish a sprint mock.', 'mock', 'Open mock tests', () => S.mocks.sprint > 0],
  ['summit', 'Summit', 'Finish a full mock with at least 75% accuracy in every activity.', 'mock', 'Open mock tests', () => S.mocks.passed > 0],
];
export const nextCamp = () => CAMPS.findIndex(([id]) => !S.camps[id]);

export const BADGES = [
  ['first', 'First win', 'Get your first right answer', () => MODS.some(([m]) => S.stats[m]?.c > 0)],
  ['dg10', 'Number cruncher', 'Solve a level 10 Digit equation', () => best('digit') >= 10],
  ['sw10', 'Switchboard', 'Solve a level 10 Switch puzzle', () => best('switch') >= 10],
  ['gr5', 'Photographic', 'Recall 5 dots perfectly', () => dotsAt(best('grid')) >= 5],
  ['combo10', 'On fire', '10 right in a row', () => S.maxCombo >= 10],
  ['combo25', 'Unstoppable', '25 right in a row', () => S.maxCombo >= 25],
  ['st3', 'Habit forming', '3-day streak', () => S.bestStreak >= 3],
  ['st7', 'Week warrior', '7-day streak', () => S.bestStreak >= 7],
  ['st30', 'Iron will', '30-day streak', () => S.bestStreak >= 30],
  ['xp1k', '1K club', 'Earn 1,000 EXP', () => S.xp >= 1000],
  ['xp5k', '5K elite', 'Earn 5,000 EXP', () => S.xp >= 5000],
  ['rz50', 'Sharp mind', '50 reasoning questions right', () => REASONING.reduce((a, m) => a + (S.stats[m]?.c || 0), 0) >= 50],
  ['sjt10', 'Judgment call', 'Think through 10 PEAK scenarios', () => S.sjt >= 10],
  ['story5', 'Storyteller', 'Save 5 interview stories', () => S.stories.length >= 5],
  ['flash5', 'Smooth talker', 'Finish 5 interview drills', () => S.flash >= 5],
  ['mock', 'Dress rehearsal', 'Finish a full mock test', () => S.mocks.full > 0],
];

// Hand out whatever has just been earned. Everything is marked before EXP is added, so nothing pays twice.
export function settle(quiet = false) {
  const say = quiet ? () => {} : notify, d = dayStr(), t = today(), qs = quests();
  for (const q of qs) if (!t.claimed.includes(q.key) && (t.n[q.key] || 0) >= q.n) {
    t.claimed.push(q.key); addXP(QUEST_XP); say(`Quest done: ${q.text}. +${QUEST_XP} EXP`);
    if (qs.every(x => t.claimed.includes(x.key))) { addXP(ALL_XP); say(`All 3 quests done today. +${ALL_XP} EXP`, 'big'); }
  }
  for (const [id, name, , , , test] of CAMPS) if (!S.camps[id] && test()) { S.camps[id] = d; say(`You reached ${name}`, 'big'); }
  for (const [id, name, , test] of BADGES) if (!S.badges[id] && test()) { S.badges[id] = d; say(`Badge: ${name}`); }
}

// Log a finished session. pbKey is set only for full-length timed runs, so personal bests stay comparable.
export function finishRun(run, pbKey) {
  if (!run.n) return null;
  db.addRun({ t: Date.now(), timed: false, L: 0, ...run });
  if (pbKey) {
    const old = S.pb[pbKey] || 0;
    if (run.c > old) { S.pb[pbKey] = run.c; save(); } else changed();
    return { old, now: S.pb[pbKey] || 0, isNew: run.c > old };
  }
  changed();
  return null;
}
