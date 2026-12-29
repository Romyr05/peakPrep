// Pages and navigation. Games live in games.js, rules for EXP and quests in progress.js.
import * as db from './db.js';
import * as P from './progress.js';
import { S, MODS, CAMPS, BADGES } from './progress.js';
import * as G from './games.js';
import { esc, pct, mmss, countdown } from './games.js';
import * as sync from './sync.js';
import { pick, shuffle, dotsAt } from './engine.js';
import { FAC, SJT, LIK, BIO, IQ, IQN, ASK, CHECK, INTEL, TAG, LINKS } from './content.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];

/* ---------- messages and header ---------- */
function toast(text, cls = '') {
  const d = document.createElement('div');
  d.className = 'toast ' + cls; d.textContent = text; $('#toasts').append(d);
  setTimeout(() => d.remove(), 4000);
}
// Good news waits until the run is over, so nothing pops up mid-game.
let held = [];
P.onNotify((...m) => { if (G.isPlaying()) held.push(m); else toast(...m); hud(); });
P.onChange(info => sync.schedulePush(info));
G.onStop(() => { held.forEach(m => toast(...m)); held = []; sync.schedulePush(); });
db.onFail(() => { $('#nosave').hidden = false; });
function hud() {
  const l = P.level(S.xp);
  $('#h-level').textContent = `Level ${l.L}`;
  $('#h-xp').value = l.into; $('#h-xp').max = l.need; $('#h-xp').title = `${l.need - l.into} EXP to level ${l.L + 1}`;
  $('#h-streak').textContent = `${P.streak()} day streak`;
}

/* ---------- Climb (home) ---------- */
const SPOTS = [[215, 384], [385, 352], [520, 316], [690, 282], [628, 226], [772, 186], [738, 126], [800, 56]];
function scene(at) {
  const line = pts => pts.map(p => p.join(',')).join(' '), here = SPOTS[Math.min(at, 7)];
  return `<svg viewBox="0 0 1200 430" aria-hidden="true">
    <circle class="sun" cx="1010" cy="96" r="38"/>
    <path class="far" d="M0 300 130 205 230 262 370 160 470 235 620 130 1010 250 1090 190 1200 262V430H0Z"/>
    <path class="peak" d="M330 430 590 205 640 178 800 50 905 160 960 182 1200 392V430Z"/>
    <path class="shade" d="M800 50 905 160 960 182 1200 392V430H880L842 300 868 210 815 140Z"/>
    <path class="snow" d="M800 50 905 160 878 170 852 146 830 172 806 138 780 164 752 146 716 162 698 132Z"/>
    <path class="near" d="M0 372 160 340 330 372 520 356 760 402 980 372 1200 404V430H0Z"/>
    <polyline class="route" points="${line(SPOTS)}"/>
    <polyline class="route walked" points="${line(SPOTS.slice(0, Math.max(at, 0) + 1))}"/>
    ${SPOTS.map(([x, y], i) => `<circle class="camp ${S.camps[CAMPS[i][0]] ? 'got' : ''}" cx="${x}" cy="${y}" r="9"/>`).join('')}
    <g class="flag" transform="translate(${here})"><path d="M0-4V-46" /><path class="cloth" d="M0-46 32-36 0-25Z"/></g></svg>`;
}
function renderHome() {
  const next = P.nextCamp(), at = next < 0 ? 7 : next, l = P.level(S.xp);
  const [, name, goal, go, cta] = next < 0 ? [, 'You reached the summit', 'Every camp is done. Keep your streak alive and beat your best mock.', 'mock', 'Open mock tests'] : CAMPS[at];
  $('#scene').innerHTML = scene(at);
  $('#goal').innerHTML = `<h1>${name}</h1><p>${goal}</p><a class="btn" href="#${go}">${cta}</a>`;
  const t = P.today(), qs = P.quests();
  $('#quests').innerHTML = qs.map(q => {
    const n = Math.min(t.n[q.key] || 0, q.n), done = t.claimed.includes(q.key);
    return `<li class="${done ? 'done' : ''}"><a href="#${q.go}">${q.text}</a><span>${done ? 'Done' : `${n} of ${q.n}`}</span><progress value="${n}" max="${q.n}" aria-label="${q.text}"></progress></li>`;
  }).join('');
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  $('#week').innerHTML = week.map(d => { const xp = S.days[P.dayStr(d)] || 0; return `<li class="${xp ? 'on' : ''}"><i></i>${d.toLocaleDateString('en', { weekday: 'short' })}<span class="sr">, ${xp ? xp + ' EXP' : 'no practice'}</span></li>`; }).join('');
  $('#streaktext').textContent = `${P.streak()} day streak, best ${S.bestStreak}. ${S.freezes ? `${S.freezes} streak freeze${S.freezes > 1 ? 's' : ''} ready, each covers one missed day.` : 'Practise 7 days in a row to earn a streak freeze.'}`;
  $('#rank').textContent = `${P.title(l.L)}, level ${l.L}. ${l.need - l.into} EXP to level ${l.L + 1}.`;
  $('#route').innerHTML = CAMPS.map(([id, n, g], i) => `<li class="${S.camps[id] ? 'got' : i === next ? 'next' : ''}"><b>${n}</b><span>${g}</span><em>${S.camps[id] ? 'Reached' : i === next ? 'You are here' : ''}</em></li>`).join('');
}

/* ---------- Train ---------- */
function renderTrain() {
  const lv = m => (S.stats[m]?.best ? `Best level ${S.stats[m].best}` : 'Not played yet');
  const rec = m => { const r = P.recent(m); return r === null ? null : r; };
  const tried = MODS.map(([m, n, v]) => ({ n, v, r: rec(m) })), fresh = tried.find(x => x.r === null), weak = fresh || tried.sort((a, b) => a.r - b.r)[0];
  $('#weak').innerHTML = fresh ? `Not tried yet: <a href="#${weak.v}">${weak.n}</a>` : `Weakest lately: <a href="#${weak.v}">${weak.n}</a>, ${Math.round(weak.r * 100)}% over your last answers`;
  const rs = ['num', 'logic', 'verbal', 'fig'].reduce((a, m) => a + (S.stats[m]?.c || 0), 0);
  $('#signs').innerHTML = [
    ['digit', 'Digit', 'Fill the gaps in an equation', lv('digit')],
    ['switch', 'Switch', 'Find the branch that reordered the symbols', lv('switch')],
    ['grid', 'Grid', 'Hold dots in memory between quick tasks', S.stats.grid?.c ? `Best: ${dotsAt(S.stats.grid.best)} dots` : 'Not played yet'],
    ['peak', 'PEAK', 'Rehearse the questionnaire and scenarios', S.peak.done ? 'Rehearsed' : 'Not rehearsed yet'],
    ['reasoning', 'Reasoning', 'Numerical, logical, verbal and figural drills', rs ? `${rs} right` : 'Not played yet'],
    ['shuffle', 'Shuffle', 'Random short rounds from everything', 'No choosing'],
  ].map(([v, n, d, r]) => `<li><a class="sign" href="#${v}"><b>${n}</b><span>${d}</span><em>${r}</em></a></li>`).join('');
}

/* ---------- Reasoning ---------- */
async function renderReasoning() {
  const m = await db.mistakes(), stage = $('#rz-stage');
  if (G.isPlaying() || location.hash !== '#reasoning') return; // a drill started while we were reading
  const again = async () => { const ids = shuffle(await db.mistakes()).slice(0, 10).map(x => x.id); if (ids.length) G.quiz(stage, { ids, again }); else { stage.innerHTML = ''; toast('No missed questions left.'); } renderReasoningCount(); };
  $('#rematch').onclick = again;
  renderReasoningCount(m.length);
}
async function renderReasoningCount(n) {
  n ??= (await db.mistakes()).length;
  $('#rematch').disabled = !n;
  $('#rematch').textContent = n ? `Rematch ${n} missed` : 'No missed questions';
}

/* ---------- PEAK ---------- */
let pkTab = 'form', order = shuffle([...SJT.keys()]), at = 0, item = 0;
// 4 sections of 7: five statements to rate, then two multiple-choice questions.
const SECTIONS = [0, 1, 2, 3].map(s => [...LIK.slice(s * 5, s * 5 + 5).map((x, i) => ({ id: s * 5 + i, rate: true, text: x[1] })), ...BIO.slice(s * 2, s * 2 + 2).map(([text, opts], i) => ({ id: 100 + s * 2 + i, text, opts }))]);
const SCALE = ['Very untrue', 'Somewhat untrue', 'Somewhat true', 'Very true'];
function renderPeak() {
  const st = $('#pk-stage'); G.stop();
  if (pkTab === 'factors') {
    st.innerHTML = `<p>P&amp;G names these five PEAK Performance Factors. The one-line descriptions are our reading.</p><dl class="facts">${Object.values(FAC).map(([n, d]) => `<dt>${n}</dt><dd>${d}</dd>`).join('')}</dl><h3>P&amp;G's five values</h3><p>Integrity, Leadership, Ownership, Passion for Winning and Trust. Read them on pg.com before your assessment and interviews.</p>`;
  } else if (pkTab === 'form') peakForm(st);
  else {
    st.innerHTML = '<div></div><button class="btn next" hidden>Next scenario</button>';
    const b = st.querySelector('.next');
    b.onclick = () => { at++; renderPeak(); };
    scenario(st.firstChild, SJT[order[at % SJT.length]], () => { b.hidden = false; b.focus({ preventScroll: true }); });
  }
}
function peakForm(st) {
  const pk = S.peak, sec = pk.sec;
  if (sec >= 4) {
    const mean = k => { const v = LIK.map(([f], i) => (f === k ? pk.a[i] : 0)).filter(Boolean); return v.reduce((a, b) => a + b, 0) / v.length; };
    st.innerHTML = `<h3>How you described yourself</h3><p>This is a mirror, not a score. High factors are good sources of interview stories. Low ones may need an example ready.</p>${Object.entries(FAC).map(([k, [n]]) => `<div class="bar"><span>${n}</span><progress value="${mean(k) - 1}" max="3" aria-label="${n}"></progress><b>${mean(k).toFixed(1)} of 4</b></div>`).join('')}<div class="acts"><a class="btn" href="#interview">Build stories</a><button class="btn quiet redo">Start over</button></div>`;
    st.querySelector('.redo').onclick = () => { S.peak = { ...pk, sec: 0, a: {} }; item = 0; P.save(); renderPeak(); };
    return;
  }
  const items = SECTIONS[sec], q = items[item], done = items.filter(x => pk.a[x.id]).length, last = item === items.length - 1;
  st.innerHTML = `<div class="count"><span>Section ${sec + 1} of 4</span><span>${done} of ${items.length} answered</span></div>
    <fieldset class="${q.rate ? 'slider' : 'choice'}"><legend>${q.rate ? '<small>How well does this describe you?</small>' : ''}${q.text}</legend>${(q.rate ? SCALE : q.opts).map((l, v) => `<label><input type="radio" name="pk" value="${v + 1}" ${pk.a[q.id] === v + 1 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
    <div class="acts"><button class="btn quiet prev" ${item ? '' : 'disabled'}>Back</button><button class="btn quiet clear">Clear answer</button><button class="btn fwd">${last ? 'Submit section' : 'Next'}</button></div><p class="note" role="status">${last ? 'You can\'t come back to a section after you submit it.' : ''}</p>`;
  st.querySelector('fieldset').onchange = e => { pk.a[q.id] = +e.target.value; P.save(); st.querySelector('.count span:last-child').textContent = `${items.filter(x => pk.a[x.id]).length} of ${items.length} answered`; };
  st.querySelector('.clear').onclick = () => { delete pk.a[q.id]; P.save(); peakForm(st); };
  st.querySelector('.prev').onclick = () => { item--; peakForm(st); };
  st.querySelector('.fwd').onclick = () => {
    if (!last) { item++; return peakForm(st); }
    const gap = items.findIndex(x => !pk.a[x.id]);
    if (gap >= 0) { item = gap; peakForm(st); st.querySelector('.note').textContent = 'Every question needs an answer before you can submit. This one is still empty.'; return; }
    pk.sec++; item = 0; if (pk.sec === 4) pk.done++;
    P.practised('peak', 10); peakForm(st);
  };
}
// One situational question. EXP is the same whatever you pick, because P&G says there are no right answers.
function scenario(st, [text, opts], onDone) {
  const ord = shuffle([...opts.keys()]);
  st.innerHTML = `<div class="question">${esc(text)}</div><p>What would you most likely do?</p><div class="opts">${ord.map((j, k) => `<button class="opt" data-j="${j}"><kbd>${k + 1}</kbd><span>${esc(opts[j][0])}</span></button>`).join('')}</div><div class="after"></div>`;
  let done = false;
  const choose = j => {
    if (done) return; done = true; S.sjt++; P.practised('sjt', 8);
    st.querySelectorAll('.opt').forEach(b => { b.disabled = true; if (+b.dataset.j === j) b.classList.add('mine'); });
    st.querySelector('.after').innerHTML = `<h3>How each option fits P&amp;G's stated factors</h3><dl class="facts">${[...opts].sort((a, b) => b[1] - a[1]).map(o => `<dt>${o === opts[j] ? 'Your pick: ' : ''}${esc(o[0])}</dt><dd><b>${['Weak fit', 'Partial fit', '', 'Strong fit'][o[1]]}</b>, ${FAC[o[2]][0].toLowerCase()}. ${esc(o[3])}</dd>`).join('')}</dl><p class="note">These ratings are our reading of P&amp;G's published values, for reflection. P&amp;G says the real PEAK has no right or wrong answers. +8 EXP either way.</p>`;
    G.setKeys(null); onDone();
  };
  st.querySelector('.opts').onclick = e => { const b = e.target.closest('.opt'); if (b) choose(+b.dataset.j); };
  G.setKeys(e => { if (/^[1-4]$/.test(e.key) && ord[+e.key - 1] !== undefined) choose(ord[+e.key - 1]); });
}

/* ---------- Interview ---------- */
let ivTab = 'drill', drill = null;
function renderInterview() {
  const st = $('#iv-stage'); G.stop(); drill?.abort(); drill = null;
  if (ivTab === 'questions') {
    st.innerHTML = `<p>Reported by candidates or in P&amp;G's own interview guide, grouped by the factor each one tests most.</p>${Object.entries(IQ).map(([k, qs]) => `<h3>${IQN[k]}</h3><ul>${qs.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`).join('')}<h3>Questions to ask them</h3><ul>${ASK.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`;
  } else if (ivTab === 'stories') stories(st);
  else {
    st.innerHTML = `<label>Draw from <select id="fl-f"><option value="">Any topic</option>${Object.entries(IQN).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><p>You get 30 seconds to pick a story, then 2 minutes to answer out loud, then a self-check.</p><button class="btn">Draw a question</button>`;
    st.querySelector('.btn').onclick = () => { const k = $('#fl-f').value; runDrill(st, pick(k ? IQ[k] : Object.values(IQ).flat())); };
  }
}
function runDrill(st, q) {
  drill = new AbortController();
  const phase = (name, sec, skip, next) => {
    const ac = new AbortController(); drill.signal.addEventListener('abort', () => ac.abort());
    st.innerHTML = `<div class="question">${esc(q)}</div><div class="count"><span>${name}</span><span class="t"></span></div><div class="tbar"><i></i></div><div class="acts"><button class="btn">${skip}</button></div>`;
    const go = () => { if (!ac.signal.aborted) { ac.abort(); next(); } };
    st.querySelector('.btn').onclick = go;
    countdown(sec, ac.signal, (t, f) => { st.querySelector('.t').textContent = mmss(t); st.querySelector('.tbar i').style.width = f * 100 + '%'; }, go);
  };
  phase('Pick your story', 30, 'I have one', () => phase('Answer out loud', 120, 'Finish answer', () => {
    st.innerHTML = `<div class="question">${esc(q)}</div><h3>Check yourself</h3>${CHECK.map(c => `<label class="check"><input type="checkbox"><span>${c}</span></label>`).join('')}<div class="acts"><button class="btn">Save result</button></div>`;
    st.querySelector('.btn').onclick = () => {
      const n = st.querySelectorAll('input:checked').length; S.flash++; P.practised('flash', 25);
      st.innerHTML = `<div class="sum"><p class="big">${n} of ${CHECK.length}</p><p>${n >= 5 ? 'Ready for the real thing.' : n >= 3 ? 'Solid. Tighten the result and your own actions.' : 'Write this one up in your story bank first.'}</p><p>+25 EXP</p><button class="btn">Back to drills</button></div>`;
      st.querySelector('.btn').onclick = renderInterview;
    };
  }));
}
function stories(st) {
  const cover = k => S.stories.filter(s => s.f.includes(k)).length;
  st.innerHTML = `<p>Aim for 6 to 8 stories with at least one for every factor. P&amp;G asks for Context, Actions and Results.</p>
    <ul class="cover">${Object.entries(FAC).map(([k, [n]]) => `<li class="${cover(k) ? '' : 'none'}"><b>${cover(k)}</b> ${n}</li>`).join('')}</ul>
    ${S.stories.map((s, i) => `<details class="story"><summary>${esc(s.t)}</summary><p><b>Context.</b> ${esc(s.c) || 'Not written yet.'}</p><p><b>Actions.</b> ${esc(s.a)}</p><p><b>Results.</b> ${esc(s.r) || 'Not written yet.'}</p><p class="note">${s.f.map(f => FAC[f][0]).join(', ')}</p><button class="btn quiet del" data-i="${i}">Delete story</button></details>`).join('')}
    <form id="story"><h3>Add a story</h3><label>Title <input name="t" required maxlength="120" placeholder="Saved the org fair after the sponsor left"></label><label>Context: the situation and the challenge <textarea name="c"></textarea></label><label>Actions: what you did, and why <textarea name="a" required></textarea></label><label>Results: numbers, outcome, lesson <textarea name="r"></textarea></label><fieldset class="picks"><legend>Which factors does it show?</legend>${Object.entries(FAC).map(([k, [n]]) => `<label class="check"><input type="checkbox" name="f" value="${k}"><span>${n}</span></label>`).join('')}</fieldset><button class="btn">Save story</button><p class="note" role="status"></p></form>`;
  st.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const d = new FormData(e.target), v = k => d.get(k).trim(), f = d.getAll('f');
    if (!v('t') || !v('a') || !f.length) { e.target.querySelector('.note').textContent = 'Add a title, your actions and at least one factor.'; return; }
    S.stories.push({ t: v('t'), c: v('c'), a: v('a'), r: v('r'), f }); P.practised('story', 15); toast('Story saved. +15 EXP'); stories(st);
  };
  st.querySelectorAll('.del').forEach(b => { b.onclick = () => { if (confirm(`Delete "${S.stories[b.dataset.i].t}"? This can't be undone.`)) { S.stories.splice(+b.dataset.i, 1); P.save(); sync.schedulePush({ forcePush: true }); stories(st); } }; });
}

/* ---------- Shuffle ---------- */
const DRAWS = [['digit', 'Digit', '3 equations'], ['switch', 'Switch', '3 puzzles'], ['grid', 'Grid', '1 memory sequence'], ['num', 'Numerical', '2 questions'], ['logic', 'Logical', '2 questions'], ['verbal', 'Verbal', '2 questions'], ['fig', 'Figural', '2 questions'], ['sjt', 'PEAK scenario', '1 situation']];
function startShuffle() {
  const stage = $('#mx-stage'), L = {}, tot = { rounds: 0, c: 0, n: 0, xp: 0 };
  let last;
  const end = () => {
    G.stop(); P.finishRun({ name: 'Shuffle', c: tot.c, n: tot.n, xp: tot.xp });
    stage.innerHTML = `<div class="sum"><p>Shuffle</p><p class="big">${tot.c} of ${tot.n}</p><p>${tot.rounds} rounds, +${tot.xp} EXP</p><button class="btn">Shuffle again</button></div>`;
    stage.querySelector('.btn').onclick = startShuffle;
  };
  const weight = k => { if (!$('#mx-weak').checked || k === 'sjt') return 1; const r = P.recent(k); return r === null ? 1.5 : 1.3 - r; };
  const next = () => {
    const pool = DRAWS.filter(d => d[0] !== last);
    let x = Math.random() * pool.reduce((a, d) => a + weight(d[0]), 0);
    const [k, name, what] = pool.find(d => (x -= weight(d[0])) <= 0) || pool[0];
    last = k; G.stop(); document.body.classList.add('playing');
    stage.innerHTML = `<div class="gbar"><b>Shuffle</b><span class="gtime">Round ${tot.rounds + 1}, ${tot.c} of ${tot.n} right</span><button class="leave">Finish</button></div><div class="sum"><p class="big">${name}</p><p>${what}</p><button class="btn go">Start ${name}</button></div>`;
    stage.querySelector('.leave').onclick = end;
    const go = stage.querySelector('.go'); go.onclick = () => run(k); go.focus({ preventScroll: true });
  };
  const run = k => {
    const o = { onQuit: end, L: L[k] || 1, onDone: r => { tot.rounds++; tot.c += r.c; tot.n += r.n; tot.xp += r.xp; if (r.L) L[k] = r.L; G.countRound(); next(); } };
    if (k === 'digit') G.digit(stage, { ...o, limit: 3 });
    else if (k === 'switch') G.switchGame(stage, { ...o, limit: 3 });
    else if (k === 'grid') G.grid(stage, { ...o, limit: 1 });
    else if (k === 'sjt') { stage.innerHTML = '<div></div><button class="btn next" hidden>Continue</button>'; const b = stage.querySelector('.next'); b.onclick = () => o.onDone({ c: 0, n: 0, xp: 8 }); scenario(stage.firstChild, pick(SJT), () => { b.hidden = false; b.focus({ preventScroll: true }); }); }
    else G.quiz(stage, { ...o, set: k, n: 2 });
  };
  next();
}

/* ---------- Progress ---------- */
async function renderMe() {
  const acc = P.accuracy(), l = P.level(S.xp), all = await db.runs();
  $('#me-sum').textContent = `${P.title(l.L)}, level ${l.L}. ${S.xp.toLocaleString()} EXP${acc === null ? '' : `, ${Math.round(acc * 100)}% accuracy overall`}. Best streak ${S.bestStreak} days, best run ${S.maxCombo} right in a row.`;
  $('#me-skills').innerHTML = MODS.map(([m, n]) => { const s = S.stats[m], r = P.recent(m); return `<tr><td>${n}</td><td>${s?.n || 0}</td><td>${s?.n ? pct(s.c, s.n) + '%' : ''}</td><td>${r === null ? '' : Math.round(r * 100) + '%'}</td><td>${s && !['num', 'logic', 'verbal', 'fig'].includes(m) ? s.best : ''}</td></tr>`; }).join('');
  const pbs = [['digit', 'Digit, 6 min', 'solved'], ['switch', 'Switch, 6 min', 'solved'], ['grid-mirror', 'Grid mirror, 4 min', 'dots'], ['grid-rotate', 'Grid rotation, 4 min', 'dots'], ['grid-combine', 'Grid combine, 4 min', 'dots']].filter(([k]) => S.pb[k]);
  $('#me-pb').innerHTML = pbs.length || S.mocks.best ? pbs.map(([k, n, u]) => `<li>${n}: <b>${S.pb[k]} ${u}</b></li>`).join('') + (S.mocks.best ? `<li>Full mock: <b>${S.mocks.best} points</b></li>` : '') : '<li>Finish a full-length timed run to set your first one.</li>';
  const rows = all.slice(-12).reverse();
  $('#me-runs').innerHTML = rows.length ? rows.map(r => `<tr><td>${new Date(r.t).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</td><td>${r.name}${r.timed ? ', timed' : ''}</td><td>${r.c} of ${r.n}</td><td>${pct(r.c, r.n)}%</td></tr>`).join('') : '<tr><td colspan="4">Sessions you finish show up here.</td></tr>';
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return [d, S.days[P.dayStr(d)] || 0]; }), top = Math.max(100, ...days.map(d => d[1]));
  $('#me-days').innerHTML = days.map(([d, v]) => `<li title="${v} EXP"><i style="height:${v / top * 100}%"></i><span>${d.getDate()}</span><span class="sr">: ${v} EXP</span></li>`).join('');
  $('#me-badges').innerHTML = BADGES.map(([id, n, d]) => `<li class="${S.badges[id] ? 'got' : ''}"><b>${n}</b><span>${d}</span><em>${S.badges[id] ? 'Earned' : ''}</em></li>`).join('');
  renderSync();
}
function renderSync() {
  const box = $('#me-sync'); if (!box) return;
  const st = sync.getState();
  if (!st.configured) {
    box.innerHTML = `<div class="sync-card"><p>Cloud sync is ready once your free Supabase Project URL and publishable key are set in <code>js/supabase-config.js</code>.</p></div>`;
    return;
  }
  if (st.user) {
    const when = st.lastSync ? `Last synced ${new Date(st.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
    const line = st.status === 'syncing' ? 'Syncing…' : st.status === 'offline' ? 'Offline — changes are saved locally and will sync when you reconnect.' : st.status === 'error' ? `Sync error: ${st.error}` : when || 'Connected';
    box.innerHTML = `<div class="sync-card"><p>Signed in as <b>${esc(st.user.email || 'account')}</b>.</p><p class="${st.status === 'error' ? 'sync-err' : 'note'}" role="status">${esc(line)}</p><div class="acts"><button class="btn" id="sy-now" ${st.status === 'syncing' ? 'disabled' : ''}>Sync now</button><button class="btn quiet" id="sy-out">Sign out</button></div></div>`;
    box.querySelector('#sy-now').onclick = () => sync.syncNow();
    box.querySelector('#sy-out').onclick = async () => { try { await sync.signOut(); toast('Signed out. Local progress stays on this device.'); } catch {} };
    return;
  }
  box.innerHTML = `<form class="sync-card" id="sy-form"><p>Sign in with the same email on your phone and PC to sync progress automatically.</p>
    <label>Email <input type="email" name="email" autocomplete="email" required placeholder="you@example.com"></label>
    <label>Password <input type="password" name="password" autocomplete="current-password" required minlength="6" placeholder="At least 6 characters"></label>
    <div class="acts"><button class="btn" type="submit" value="in">Sign in</button><button class="btn quiet" type="submit" value="up">Create account</button></div>
    <p class="${st.status === 'error' ? 'sync-err' : 'note'}" id="sy-msg" role="status">${st.status === 'error' ? esc(st.error) : ''}</p></form>`;
  box.querySelector('#sy-form').onsubmit = async e => {
    e.preventDefault();
    const form = e.target, msg = form.querySelector('#sy-msg');
    const email = form.email.value.trim(), pw = form.password.value;
    const mode = e.submitter?.value || 'in';
    form.querySelectorAll('button').forEach(b => { b.disabled = true; });
    msg.className = 'note'; msg.textContent = mode === 'up' ? 'Creating account…' : 'Signing in…';
    try {
      if (mode === 'up') {
        const res = await sync.signUp(email, pw);
        if (res.confirmed) { toast('Account created and synced.'); await renderMe(); }
        else { msg.textContent = 'Account created. Check your email to confirm, then sign in.'; form.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
      } else {
        await sync.signIn(email, pw);
        toast('Signed in and synced.');
        await renderMe();
      }
    } catch (err) {
      msg.className = 'sync-err'; msg.textContent = err?.message || 'Could not sign in.';
      form.querySelectorAll('button').forEach(b => { b.disabled = false; });
    }
  };
}
const say = t => { $('#me-msg').textContent = t; };
$('#me-export').onclick = async () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(await P.exportAll())], { type: 'application/json' }));
  a.download = `peakprep-${P.dayStr()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say('Backup downloaded.');
};
async function restore(text) {
  if (!confirm('Replace all progress in this browser with the backup?')) return;
  try { await P.importAll(text); sync.schedulePush({ forcePush: true }); hud(); await renderMe(); say('Backup restored.'); } catch { say('That isn\'t a PeakPrep backup, so nothing was changed.'); }
}
$('#me-file').onchange = async e => { const f = e.target.files[0]; if (f) await restore(await f.text()); e.target.value = ''; };
$('#me-paste').onclick = () => restore($('#me-code').value);
$('#me-reset').onclick = async () => {
  if (!confirm('Erase all progress, stories and history in this browser? Download a backup first if you might want it back.')) return;
  try { await P.reset(); sync.schedulePush({ forcePush: true }); item = 0; hud(); await renderMe(); say('Progress erased.'); } catch { say('Erasing failed, so nothing was changed.'); }
};

/* ---------- Guide ---------- */
function renderIntel() {
  $('#intel').innerHTML = INTEL.map(([h, fs]) => `<h2>${h}</h2><ul class="claims">${fs.map(([t, k, s]) => `<li><b class="tag ${TAG[k][0]}">${TAG[k][1]}</b><p>${esc(t)}</p><small>${esc(s)}</small></li>`).join('')}</ul>`).join('') + `<h2>Read the sources</h2><ul>${LINKS.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul>`;
}

/* ---------- navigation ---------- */
const PAGES = { home: renderHome, train: renderTrain, digit: 0, switch: 0, grid: 0, reasoning: renderReasoning, peak: renderPeak, shuffle: 0, mock: 0, interview: renderInterview, me: renderMe, intel: renderIntel };
const PARENT = { digit: 'train', switch: 'train', grid: 'train', reasoning: 'train', peak: 'train', shuffle: 'train' };
function route() {
  const h = location.hash.slice(1), v = Object.hasOwn(PAGES, h) ? h : 'home';
  G.stop(); drill?.abort(); drill = null;
  $$('.stage').forEach(s => { s.innerHTML = ''; });
  $$('main > section').forEach(s => { s.hidden = s.id !== 'v-' + v; });
  $$('nav a').forEach(a => { if (a.hash === '#' + (PARENT[v] || v)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (PAGES[v]) PAGES[v]();
  hud(); scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('beforeunload', e => { if (G.isPlaying()) e.preventDefault(); });
const refreshView = () => {
  hud();
  const v = location.hash.slice(1) || 'home';
  if (['home', 'train', 'me'].includes(v) || (v === 'peak' && pkTab === 'form')) PAGES[v]();
};
// Pick up progress made in another tab or device when you come back to this one. Pages that show or hold saved data are redrawn;
// Interview is left alone so a half-typed story survives.
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && !G.isPlaying() && !drill && await db.loadProfile()) {
    await P.load();
    refreshView();
    sync.syncNow();
  }
});

const toMock = () => { $('#mk-stage').innerHTML = ''; hud(); };
const START = {
  digit: sec => G.digit($('#dg-stage'), { sec }), switch: sec => G.switchGame($('#sw-stage'), { sec }),
  grid: sec => G.grid($('#gr-stage'), { sec, kind: $('#gr-kind').value }),
  shuffle: startShuffle, full: () => G.mock($('#mk-stage'), false, toMock), sprint: () => G.mock($('#mk-stage'), true, toMock),
  quiz: () => G.quiz($('#rz-stage'), { set: $('#rz-set').value, n: +$('#rz-n').value, timed: $('#rz-timed').checked }),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-start]'); if (b) START[b.dataset.start](+b.dataset.sec || undefined); });
const tabs = (id, set) => { $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; $$(id + ' button').forEach(x => x.setAttribute('aria-pressed', x === b)); set(b.dataset.v); }; };
tabs('#pk-tabs', v => { pkTab = v; renderPeak(); });
tabs('#iv-tabs', v => { ivTab = v; renderInterview(); });

$('#nosave').hidden = await db.open();
await P.load();
route();
sync.init({
  isBusy: () => G.isPlaying() || !!drill,
  onStatus: () => { if ((location.hash.slice(1) || 'home') === 'me') renderSync(); },
  onData: () => { if (!G.isPlaying() && !drill) refreshView(); },
});
