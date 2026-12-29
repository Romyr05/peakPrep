// The playable screens. Each game takes (stage element, options):
//   sec     time limit in seconds; leave out for practice, which has no clock and explains mistakes
//   limit   stop after this many puzzles (Shuffle)
//   onDone  called with the result instead of showing the summary (Shuffle, mocks)
//   onQuit  called when the player leaves early (Shuffle, mocks)
import * as E from './engine.js';
import { symbolSVG, taskSVG } from './draw.js';
import { byId, newQuestion } from './questions.js';
import { S, record, finishRun, addXP, settle, save, count, resolveMistake } from './progress.js';
import * as db from './db.js';

export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const lockIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="5" y="10" width="14" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="15" r="1.7" fill="currentColor"/></svg>';
const lockBtn = '<button class="lock" disabled aria-label="Lock in your answer">' + lockIcon + '</button>';

/* ---------- one running session at a time ---------- */
let running = null, keys = null, stopped = () => {};
export const onStop = fn => { stopped = fn; };
export const setKeys = fn => { keys = fn; };
export const isPlaying = () => document.body.classList.contains('playing');
export function stop() { running?.abort(); running = null; keys = null; document.body.classList.remove('playing'); stopped(); }
document.addEventListener('keydown', e => {
  if (!keys || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=radio]),textarea,select')) return;
  if (e.key === 'Enter' && e.target.closest('button,a')) return; // let the focused button do its own thing
  keys(e);
});
// A mouse click leaves focus on the button, and Enter would press it again instead of locking the answer.
document.addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); });

// Count down, calling tick(secondsLeft, fraction) until time is up or the signal aborts. Uses the clock, so a sleeping tab can't stretch time.
export function countdown(sec, signal, tick, end) {
  const until = Date.now() + sec * 1000;
  const step = () => { const left = Math.max(0, until - Date.now()); tick(Math.ceil(left / 1000), left / (sec * 1000)); if (!left) { clearInterval(h); end(); } };
  const h = setInterval(step, 100);
  signal.addEventListener('abort', () => clearInterval(h));
  step();
}

// Draw the frame every game shares (name, level, time left, leave) and return the session.
function session(stage, name, o, onEnd) {
  stop();
  const ac = running = new AbortController(), signal = ac.signal;
  document.body.classList.add('playing');
  stage.innerHTML = `<div class="gbar"><b>${name}</b><span class="glv" hidden>Level <b></b></span><span class="gtime">${o.sec ? '' : 'Practice'}</span><button class="leave">Leave</button></div>
    <div class="tbar" ${o.sec ? '' : 'hidden'}><i></i></div><div class="play"></div><div class="fb" role="status"></div>`;
  const $ = q => stage.querySelector(q), fb = $('.fb');
  const s = {
    L: o.L || 1, c: 0, n: 0, xp: 0, missed: [], signal, $, play: $('.play'),
    level() { $('.glv').hidden = false; $('.glv b').textContent = s.L; },
    say(ok, text) { fb.className = 'fb ' + (ok ? 'ok' : 'bad'); fb.textContent = text; fb.scrollIntoView({ block: 'nearest' }); },
    hush() { fb.className = 'fb'; fb.textContent = ''; },
    later(fn, ms) { const h = setTimeout(fn, ms); signal.addEventListener('abort', () => clearTimeout(h)); },
    // Score one puzzle. Timed runs don't say if you were right, like the real test; misses wait for the review at the end.
    mark(mod, ok, base, why, next) {
      const xp = record(mod, ok, s.L, base);
      s.n++; s.xp += xp; if (ok) s.c++; else s.missed.push(why);
      if (o.sec) return s.later(next, 250);
      s.say(ok, ok ? `Correct. +${xp} EXP` : why);
      if (ok) return s.later(() => { s.hush(); next(); }, 450);
      const b = document.createElement('button'); b.className = 'btn next'; b.textContent = 'Next puzzle';
      b.onclick = () => { b.remove(); s.hush(); next(); stage.scrollIntoView({ block: 'start' }); };
      fb.append(b); b.focus({ preventScroll: true }); fb.scrollIntoView({ block: 'nearest' });
    },
    finish() { if (signal.aborted) return; stop(); onEnd(s); },
  };
  $('.leave').onclick = () => {
    if (!o.onQuit) return s.finish();
    if (confirm('Leave now? This session will end here.')) { stop(); o.onQuit(); }
  };
  if (o.sec) countdown(o.sec, signal, (t, f) => { $('.gtime').textContent = mmss(t); $('.tbar i').style.width = f * 100 + '%'; }, s.finish);
  stage.scrollIntoView({ block: 'start' });
  return s;
}

function summary(stage, { name, big, facts, xp, pb, missed = [], again }) {
  stage.innerHTML = `<div class="sum"><p>${name}</p><p class="big">${big}</p><p>${facts.join(', ')}</p>
    ${pb ? `<p class="pb">${pb.isNew ? `New personal best${pb.old ? `, up from ${pb.old}` : ''}` : `Personal best: ${pb.now}`}</p>` : ''}
    <p>+${xp} EXP</p><button class="btn again">Play again</button></div>
    ${missed.length ? `<details class="review" ${missed.length < 6 ? 'open' : ''}><summary>Review ${missed.length} missed</summary><ol>${missed.map(m => `<li>${m}</li>`).join('')}</ol></details>` : ''}`;
  stage.querySelector('.again').onclick = again;
  stage.querySelector('.again').focus({ preventScroll: true });
  stage.scrollIntoView({ block: 'start' });
}

/* ---------- Digit ---------- */
export function digit(stage, o = {}) {
  const s = session(stage, 'Digit', o, s => {
    const res = { c: s.c, n: s.n, L: s.L, xp: s.xp };
    const pb = finishRun({ name: 'Digit', timed: !!o.sec, ...res }, o.sec === 360 && 'digit');
    if (o.onDone) return o.onDone(res);
    summary(stage, { name: 'Digit', big: `${s.c} solved`, facts: [`${pct(s.c, s.n)}% accuracy`, `finished at level ${s.L}`], xp: s.xp, pb, missed: s.missed, again: () => digit(stage, o) });
  });
  s.play.innerHTML = `<div class="eq"></div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-d="${d}">${d}</button>`).join('')}</div>
    <div class="pad-acts"><button class="trash back">Backspace</button><button class="trash clear">Clear</button></div>${lockBtn}<p class="hint">Keys: 1 to 9 fill, arrows move, Backspace clears, Enter locks</p>`;
  const { $ } = s;
  let P, fill, sel, busy;
  const paint = () => {
    s.play.querySelectorAll('.gap').forEach((g, i) => { g.textContent = fill[i] || ''; g.setAttribute('aria-label', `Gap ${i + 1}, ${fill[i] || 'empty'}`); g.setAttribute('aria-pressed', i === sel); });
    s.play.querySelectorAll('.pad button').forEach(b => { b.disabled = fill.includes(+b.dataset.d); });
    $('.lock').disabled = !fill.every(Boolean);
  };
  const fresh = () => {
    if (o.limit && s.n >= o.limit) return s.finish();
    P = E.digitGen(s.L); fill = P.sol.map(() => 0); sel = 0; busy = false; s.level();
    $('.eq').innerHTML = P.sol.map((_, i) => `<button class="gap" data-i="${i}"></button>${i < P.ops.length ? `<span>${P.ops[i]}</span>` : ''}`).join('') + `<span>=</span><span>${P.target}</span>`;
    paint();
  };
  const put = d => { if (busy || (d && fill.includes(d))) return; fill[sel] = d; if (d && fill.includes(0)) sel = fill.indexOf(0); paint(); };
  const backspace = () => { if (busy) return; ({ fill, sel } = E.digitBack(fill, sel)); paint(); };
  const lock = () => {
    if (busy || !fill.every(Boolean)) return;
    busy = true;
    const ok = E.digitOk(P, fill);
    s.mark('digit', ok, 8, ok ? '' : `${E.eqText(fill, P.ops)} makes ${E.evalEq(fill, P.ops)}, not ${P.target}. One answer: ${E.eqText(P.sol, P.ops)}.`, fresh);
    s.L = ok ? Math.min(20, s.L + 1) : Math.max(1, s.L - 1);
  };
  $('.eq').onclick = e => { const g = e.target.closest('.gap'); if (g && !busy) { const i = +g.dataset.i; if (i === sel && fill[i]) fill[i] = 0; else sel = i; paint(); } };
  $('.pad').onclick = e => { const b = e.target.closest('button'); if (b) put(+b.dataset.d); };
  $('.back').onclick = backspace;
  $('.clear').onclick = () => { if (busy) return; fill.fill(0); sel = 0; paint(); };
  $('.lock').onclick = lock;
  fresh();
  setKeys(e => {
    if (/^[1-9]$/.test(e.key)) put(+e.key);
    else if (e.key === 'Backspace') backspace();
    else if (e.key === 'Enter') { e.preventDefault(); lock(); }
    else if (!busy && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { sel = (sel + (e.key === 'ArrowRight' ? 1 : P.sol.length - 1)) % P.sol.length; paint(); }
  });
}

/* ---------- Switch ---------- */
export function switchGame(stage, o = {}) {
  const s = session(stage, 'Switch', o, s => {
    const res = { c: s.c, n: s.n, L: s.L, xp: s.xp };
    const pb = finishRun({ name: 'Switch', timed: !!o.sec, ...res }, o.sec === 360 && 'switch');
    if (o.onDone) return o.onDone(res);
    summary(stage, { name: 'Switch', big: `${s.c} solved`, facts: [`${pct(s.c, s.n)}% accuracy`, `finished at level ${s.L}`], xp: s.xp, pb, missed: s.missed, again: () => switchGame(stage, o) });
  });
  s.play.innerHTML = `<div class="tube"></div>${lockBtn}<p class="hint">Keys: 1 to 3 pick a branch, Enter locks</p>`;
  const { $ } = s;
  let P, sel, busy;
  const row = a => `<div class="symbols">${a.map(symbolSVG).join('')}</div>`;
  const fresh = () => {
    if (o.limit && s.n >= o.limit) return s.finish();
    P = E.switchGen(s.L); sel = -1; busy = false; s.level(); $('.lock').disabled = true;
    const choose = `<div class="branches" role="group" aria-label="Pick a branch">${P.opts.map((c, i) => `<button class="branch" data-i="${i}" aria-pressed="false">${c.join(' ')}</button>`).join('')}</div>`;
    const known = P.known ? `<div class="known" aria-label="Known branch">${P.known.join(' ')}</div>` : '', pipe = '<i class="pipe"></i>';
    $('.tube').innerHTML = row(P.top) + '<i class="funnel"></i>' + (P.type === 'single' ? choose : P.type === 'second' ? known + pipe + choose : choose + pipe + known) + '<i class="funnel up"></i>' + row(P.out);
  };
  const choose = i => { if (busy || i >= P.opts.length) return; sel = i; s.play.querySelectorAll('.branch').forEach((b, j) => b.setAttribute('aria-pressed', j === i)); $('.lock').disabled = false; };
  const lock = () => {
    if (busy || sel < 0) return;
    busy = true;
    const right = P.opts.indexOf(P.ans), ok = sel === right;
    if (!o.sec) s.play.querySelectorAll('.branch').forEach((b, j) => { if (j === right) b.classList.add('right'); else if (j === sel) b.classList.add('wrong'); });
    s.mark('switch', ok, 9, E.switchWhy(P), fresh);
    s.L = ok ? Math.min(15, s.L + 1) : Math.max(1, s.L - 1);
  };
  $('.tube').onclick = e => { const b = e.target.closest('.branch'); if (b) choose(+b.dataset.i); };
  $('.lock').onclick = lock;
  fresh();
  setKeys(e => { if (/^[1-3]$/.test(e.key)) choose(+e.key - 1); else if (e.key === 'Enter') { e.preventDefault(); lock(); } });
}

/* ---------- Grid ---------- */
export const ROUNDS = { mirror: ['Round 1, mirror', 'Is it symmetrical?'], rotate: ['Round 2, rotation', 'Rotated but identical?'], combine: ['Round 3, combine', 'Correct?'] };
// P&G doesn't publish these. Other simulators use 1 to 3 s per dot, 7 to 8 s per task and 12 to 14 s for recall.
const DOT_MS = 2000;
const taskSec = L => Math.max(6, 10 - Math.floor(L / 2));

export async function grid(stage, o = {}) {
  const kind = o.kind || 'mix';
  const s = session(stage, 'Grid', o, s => {
    const res = { seq: t.seq, perfect: t.perfect, dots: t.dots, dotsOk: t.dotsOk, tasks: t.tasks, tasksOk: t.tasksOk, L: s.L, xp: s.xp, c: t.dotsOk + t.tasksOk, n: t.dots + t.tasks };
    const pb = finishRun({ name: { mirror: 'Grid mirror', rotate: 'Grid rotation', combine: 'Grid combine', mix: 'Grid mixed' }[kind], timed: !!o.sec, c: t.dotsOk, n: t.dots, L: s.L, xp: s.xp }, o.sec === 240 && kind !== 'mix' && 'grid-' + kind);
    if (o.onDone) return o.onDone(res);
    summary(stage, { name: 'Grid', big: `${t.dotsOk} of ${t.dots} dots`, facts: [`${t.perfect} perfect sequences`, `${pct(t.tasksOk, t.tasks)}% on the tasks`, `finished at level ${s.L}`], xp: s.xp, pb, missed: s.missed, again: () => grid(stage, o) });
  });
  const t = { seq: 0, perfect: 0, dots: 0, dotsOk: 0, tasks: 0, tasksOk: 0 };
  const { play, signal } = s;
  // Wait for an answer, or for the small bar to empty (timed runs). A finished session never answers, so the loop just stops.
  const ask = (sec, setup, onTimeout = () => null) => new Promise(done => {
    const ac = new AbortController(), end = v => { if (ac.signal.aborted || signal.aborted) return; ac.abort(); done(v); };
    signal.addEventListener('abort', () => ac.abort());
    setup(end);
    if (sec) countdown(sec, ac.signal, (_, f) => { const bar = play.querySelector('.mini i'); if (bar) bar.style.width = f * 100 + '%'; }, () => end(onTimeout()));
  });
  const wait = ms => new Promise(done => s.later(done, ms));
  const board = (holes, cell) => `<div class="board">${holes.map((h, i) => cell(i, `style="left:${h.x.toFixed(1)}%;top:${h.y.toFixed(1)}%"`)).join('')}</div>`;
  const mini = o.sec ? '<div class="mini"><i></i></div>' : '';

  while (!signal.aborted) {
    s.level();
    const D = E.dotsAt(s.L), holes = E.holesGen(), cells = E.shuffle([...holes.keys()]).slice(0, D);
    for (let i = 0; i < D; i++) {
      setKeys(null);
      play.innerHTML = `<p class="ask">Remember dot ${i + 1}</p>` + board(holes, (j, at) => `<i class="hole ${j === cells[i] ? 'lit' : ''}" ${at}></i>`);
      await wait(DOT_MS);
      const T = E.taskGen(kind === 'mix' ? E.pick(Object.keys(ROUNDS)) : kind, s.L);
      play.innerHTML = `${mini}<p class="ask">${ROUNDS[T.kind][1]}</p><div class="task">${taskSVG(T)}</div><div class="yn"><button class="btn" data-a="1">Yes</button><button class="btn" data-a="0">No</button></div><p class="hint">Keys: Y or N</p>`;
      const ans = await ask(o.sec && taskSec(s.L), end => {
        play.querySelector('.yn').onclick = e => { const b = e.target.closest('button'); if (b) end(b.dataset.a === '1'); };
        setKeys(e => { const k = e.key.toLowerCase(); if (k === 'y' || k === 'n') end(k === 'y'); });
      });
      setKeys(null);
      play.querySelectorAll('.yn button').forEach(b => { b.disabled = true; });
      const ok = ans === T.yes;
      t.tasks++; if (ok) t.tasksOk++;
      s.xp += record('spatial', ok, s.L, 3);
      const why = `The answer was ${T.yes ? 'yes' : 'no'}. ${T.why}`;
      if (!ok) s.missed.push(`<div class="task small">${taskSVG(T)}</div>${ans === null ? 'Out of time. ' : ''}${why}`);
      if (!o.sec) { s.say(ok, ok ? 'Correct' : why); await wait(ok ? 300 : 2200); s.hush(); }
    }
    const picks = [];
    const got = await ask(o.sec && 5 + D * 2, end => {
      play.innerHTML = `${mini}<p class="ask"></p>${board(holes, (j, at) => `<button class="hole" data-j="${j}" ${at}></button>`)}<div class="acts"><button class="btn quiet undo">Undo</button><button class="btn submit">Submit</button></div>`;
      const paint = () => {
        play.querySelector('.ask').textContent = `Tap the ${D} dots in order: ${picks.length} of ${D}`;
        play.querySelectorAll('.hole').forEach((b, j) => { const k = picks.indexOf(j); b.classList.toggle('lit', k >= 0); b.textContent = k >= 0 ? k + 1 : ''; b.setAttribute('aria-label', `Hole ${j + 1}${k >= 0 ? `, picked ${k + 1}` : ''}`); });
        play.querySelector('.undo').disabled = !picks.length; play.querySelector('.submit').disabled = picks.length < D;
      };
      play.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.matches('.undo')) picks.pop();
        else if (b.matches('.submit')) return end(picks);
        else if (b.dataset.j && picks.length < D && !picks.includes(+b.dataset.j)) picks.push(+b.dataset.j);
        paint();
      };
      paint();
    }, () => picks);
    play.onclick = null;
    const right = cells.filter((c, i) => got[i] === c).length, perfect = right === D;
    t.seq++; t.dots += D; t.dotsOk += right; if (perfect) t.perfect++;
    const xp = record('grid', perfect, s.L, 4 + D * 3); s.xp += xp;
    s.L = perfect ? Math.min(10, s.L + 1) : right < D / 2 ? Math.max(1, s.L - 1) : s.L;
    if (o.sec) { if (!perfect) s.missed.push(`Recall: ${right} of ${D} dots in the right order.`); continue; }
    play.innerHTML = `<p class="ask">${perfect ? 'Perfect recall' : `${right} of ${D} right`}</p>` + board(holes, (j, at) => { const k = cells.indexOf(j); return `<i class="hole ${k < 0 ? '' : got[k] === j ? 'good' : 'lit'}" ${at}>${k < 0 ? '' : k + 1}</i>`; });
    s.say(perfect, perfect ? `Correct. +${xp} EXP` : 'The numbers show the right order. Green ones you got.');
    await wait(perfect ? 1000 : 3000);
    s.hush();
    if (o.limit && t.seq >= o.limit) return s.finish();
  }
}

/* ---------- Reasoning ---------- */
// o.set + o.n for a drill, or o.ids to replay missed questions.
export function quiz(stage, o) {
  const total = o.ids ? o.ids.length : o.n, name = o.ids ? 'Rematch' : 'Reasoning';
  let asked = 0, Q, answered, clock;
  const s = session(stage, name, { onQuit: o.onQuit }, s => {
    clock?.abort();
    const res = { c: s.c, n: s.n, xp: s.xp };
    finishRun({ name, timed: !!o.timed, ...res });
    if (o.onDone) return o.onDone(res);
    summary(stage, { name, big: `${s.c} of ${s.n}`, facts: [`${pct(s.c, s.n)}% accuracy`, ...(s.n > s.c ? ['missed questions are saved for a rematch'] : [])], xp: s.xp, again: () => (o.ids ? o.again() : quiz(stage, o)) });
  });
  s.signal.addEventListener('abort', () => clock?.abort());
  const next = () => {
    if (asked >= total) return s.finish();
    Q = o.ids ? byId(o.ids[asked]) : newQuestion(o.set); asked++; answered = false;
    s.$('.gtime').textContent = `${asked} of ${total}`; s.hush();
    s.play.innerHTML = `${o.timed ? '<div class="mini wide"><i></i></div>' : ''}<div class="question">${Q.q}</div><div class="opts ${Q.fig ? 'figs' : ''}">${Q.opts.map((x, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd><span>${Q.fig ? x : esc(x)}</span></button>`).join('')}</div><div class="after"></div>`;
    s.play.querySelector('.opts').onclick = e => { const b = e.target.closest('.opt'); if (b) answer(+b.dataset.i); };
    if (o.timed) { clock = new AbortController(); countdown(60, clock.signal, (_, f) => { s.play.querySelector('.mini i').style.width = f * 100 + '%'; }, () => answer(-1)); }
    stage.scrollIntoView({ block: 'start' });
  };
  const answer = i => {
    if (answered || i >= Q.opts.length) return;
    answered = true; clock?.abort();
    const ok = i === Q.a, xp = record(Q.mod, ok, 1, 10);
    s.n++; s.xp += xp; if (ok) s.c++;
    if (ok) { if (o.ids) resolveMistake(Q.id); } else db.addMistake({ id: Q.id, t: Date.now() });
    s.play.querySelectorAll('.opt').forEach((b, j) => { b.disabled = true; if (j === Q.a) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); });
    s.play.querySelector('.after').innerHTML = `<p class="why" role="status"><b class="${ok ? 't-off' : 't-bad'}">${ok ? `Correct. +${xp} EXP` : i < 0 ? 'Out of time.' : 'Not this time.'}</b> ${esc(Q.ex)}</p><button class="btn next">${asked < total ? 'Next question' : 'See results'}</button>`;
    const b = s.play.querySelector('.next'); b.onclick = next; b.focus({ preventScroll: true });
  };
  setKeys(e => { if (/^[1-4]$/.test(e.key)) answer(+e.key - 1); else if (e.key === 'Enter' && answered) { e.preventDefault(); next(); } });
  next();
}

/* ---------- Mock test ---------- */
export function mock(stage, sprint, onQuit) {
  const len = sprint ? [120, 120, 120] : [360, 360, 240];
  const kinds = Object.keys(ROUNDS), res = [];
  const parts = [
    ['Digit', 'Fill every gap with 1 to 9, each used once. Multiplication first.', o => digit(stage, o), len[0]],
    ['Switch', 'Pick the branch that turns the top row into the bottom row.', o => switchGame(stage, o), len[1]],
    ...(sprint ? [['Grid', 'Remember each dot, answer the task, then tap the dots in order. Tasks are mixed.', o => grid(stage, { ...o, kind: 'mix' }), len[2]]]
      : kinds.map(k => ['Grid, ' + ROUNDS[k][0].toLowerCase(), `Remember each dot, answer "${ROUNDS[k][1]}", then tap the dots in order.`, o => grid(stage, { ...o, kind: k }), len[2]])),
  ];
  const quit = () => { stop(); onQuit(); };
  const part = i => {
    if (i === parts.length) return results();
    const [name, text, play, sec] = parts[i];
    stop(); document.body.classList.add('playing');
    stage.innerHTML = `<div class="gbar"><b>${sprint ? 'Sprint mock' : 'Full mock'}</b><span class="gtime">Part ${i + 1} of ${parts.length}</span><button class="leave">Leave</button></div><div class="sum"><p class="big">${name}</p><p>${text}</p><p>${sec / 60} minutes. The clock starts when you do.</p><button class="btn go">Start ${name.split(',')[0]}</button></div>`;
    stage.querySelector('.leave').onclick = quit;
    const go = stage.querySelector('.go'); go.onclick = () => play({ sec, onDone: r => { res.push(r); part(i + 1); }, onQuit: quit }); go.focus({ preventScroll: true });
    stage.scrollIntoView({ block: 'start' });
  };
  const results = () => {
    const [d, w, ...g] = res, add = k => g.reduce((a, r) => a + r[k], 0);
    const rows = [['Digit', d.c, d.n], ['Switch', w.c, w.n], ['Grid memory', add('dotsOk'), add('dots')], ['Grid tasks', add('tasksOk'), add('tasks')]];
    const score = rows.reduce((a, r) => a + r[1], 0), n = rows.reduce((a, r) => a + r[2], 0), prev = S.mocks.best;
    // An untouched mock is not a finished one.
    const tried = rows.every(r => r[2] > 0), bonus = tried ? (sprint ? 25 : 60) : 0;
    if (tried) {
      S.mocks[sprint ? 'sprint' : 'full']++;
      if (!sprint) { S.mocks.best = Math.max(prev, score); if (rows.every(r => r[1] / r[2] >= 0.75)) S.mocks.passed++; }
      addXP(bonus); settle(); save();
    }
    finishRun({ name: sprint ? 'Sprint mock' : 'Full mock', timed: true, c: score, n, xp: bonus });
    stage.innerHTML = `<div class="sum"><p>${sprint ? 'Sprint mock' : 'Full mock'}</p><p class="big">${score} points</p>${!sprint && prev ? `<p>Your best before this: ${prev}</p>` : ''}<p>${tried ? `+${bonus} EXP bonus` : 'Answer something in every part to earn the bonus.'}</p></div>
      <div class="scroll"><table><thead><tr><th>Activity</th><th>Right</th><th>Accuracy</th><th>Summit bar (75%)</th></tr></thead><tbody>${rows.map(([a, c, n]) => `<tr><td>${a}</td><td>${c} of ${n}</td><td>${pct(c, n)}%</td><td>${n && c / n >= 0.75 ? 'Cleared' : 'Not yet'}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">P&amp;G publishes no pass mark. The 75% bar is ours, as a personal target.</p><div class="acts"><button class="btn again">Back to mock tests</button></div>`;
    stage.querySelector('.again').onclick = quit;
    stage.scrollIntoView({ block: 'start' });
  };
  part(0);
}

export const countRound = () => { count('shuffle'); settle(); save(); };
