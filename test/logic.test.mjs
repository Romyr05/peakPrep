// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { BANK, byId, newQuestion } from '../js/questions.js';
import * as P from '../js/progress.js';
import { SJT, FAC } from '../js/content.js';

const times = (n, fn) => { for (let i = 0; i < n; i++) fn(i); };

test('Digit: P&G sample equation, × first, each digit once', () => {
  const p = { ops: ['+'], target: 7, sol: [3, 4] };
  for (const pair of [[3, 4], [2, 5], [1, 6], [4, 3], [5, 2], [6, 1]]) assert(E.digitOk(p, pair));
  assert.equal(E.evalEq([2, 3, 4], ['+', '×']), 14);
  assert.equal(E.evalEq([9, 2, 3], ['−', '×']), 3);
  assert(!E.digitOk({ ops: ['+'], target: 8, sol: [3, 5] }, [4, 4]));
  times(4000, i => { const d = E.digitGen(1 + i % 20); assert(E.digitOk(d, d.sol)); assert(d.sol.length <= 4); if (i % 20 >= 5) assert(d.ops.includes('×')); });
  // Aon's published examples
  assert.equal(E.evalEq([6, 8, 5], ['+', '×']), 46);
  assert.equal(E.evalEq([9, 7, 5, 3], ['×', '−', '−']), 55);
  assert.equal(E.evalEq([9, 1, 8, 2], ['−', '+', '−']), 14);
  // Backspace clears current filled gap, or last filled gap when cursor moved to an empty one
  assert.deepEqual(E.digitBack([0, 0, 5, 0], 0), { fill: [0, 0, 0, 0], sel: 2 });
  assert.deepEqual(E.digitBack([1, 2, 0, 0], 2), { fill: [1, 0, 0, 0], sel: 1 });
  assert.deepEqual(E.digitBack([1, 2, 3, 4], 1), { fill: [1, 0, 3, 4], sel: 1 });
  assert.deepEqual(E.digitBack([0, 0, 0, 0], 0), { fill: [0, 0, 0, 0], sel: 0 });
});

test('Switch: P&G sample code, three branches, exactly one right', () => {
  assert.deepEqual(E.applyCode(['square', 'triangle', 'cross', 'circle'], [3, 2, 4, 1]), ['cross', 'triangle', 'circle', 'square']);
  times(4000, i => {
    const p = E.switchGen(1 + i % 15);
    const run = c => p.type === 'single' ? E.applyCode(p.top, c) : p.type === 'second' ? E.applyCode(E.applyCode(p.top, p.known), c) : E.applyCode(E.applyCode(p.top, c), p.known);
    assert.equal(p.opts.length, 3);
    assert.equal(p.opts.filter(c => run(c).join() === p.out.join()).length, 1);
    assert.equal(run(p.ans).join(), p.out.join());
  });
});

test('Grid: every yes/no task has the answer it claims', () => {
  times(6000, i => {
    const L = 1 + i % 10, t = E.taskGen(['mirror', 'rotate', 'combine'][i % 3], L);
    if (t.kind === 'mirror') { assert.equal(t.left.length, 32); assert.equal(E.same(E.mirror(t.left, 4), t.right), t.yes); }
    if (t.kind === 'rotate') { assert.equal([1, 2, 3].some(k => E.same(E.rotate(t.left, 5, k), t.right)), t.yes); }
    if (t.kind === 'combine') assert.equal(E.same(t.left.map((v, j) => t.op === '+' ? v || t.right[j] : v && !t.right[j]), t.result), t.yes);
  });
  assert.deepEqual([1, 3, 5, 7, 10].map(E.dotsAt), [2, 3, 4, 5, 5]);
});

test('Grid: holes never overlap and stay on the board', () => times(2000, () => {
  const h = E.holesGen();
  assert.equal(h.length, 16);
  h.forEach((a, i) => {
    assert(a.x > 8 && a.x < 92 && a.y > 8 && a.y < 92);
    h.slice(i + 1).forEach(b => {
      assert(Math.hypot(a.x - b.x, a.y - b.y) >= 14);
      // On a 288px board (320px viewport) with 32px circles (+4px tap halo), centres stay >= 40px apart
      assert(Math.hypot((a.x - b.x) * 2.88, (a.y - b.y) * 2.88 / 1.15) >= 40);
    });
  });
}));

test('Reasoning: distinct options, one marked answer, ids rebuild the same question', () => {
  for (const mod in BANK) BANK[mod].forEach((_, g) => times(1500, s => {
    const q = byId(`${mod}.${g}.${s * 7919}`);
    assert(q.opts.length >= 3 && q.a >= 0 && q.a < q.opts.length, q.q);
    assert.equal(new Set(q.opts).size, q.opts.length, `${mod}.${g} ${q.opts}`);
    assert(!/NaN|undefined|Add -/.test(q.q + q.opts + q.ex), q.ex);
  }));
  const q = newQuestion('mix');
  assert.deepEqual(byId(q.id), q);
  assert.equal(byId('constructor.0.1'), null);
});

test('Scenarios: one best option each, known factors only', () => SJT.forEach(([q, o]) => {
  assert.equal(o.filter(x => x[1] === 3).length, 1, q);
  o.forEach(x => assert(FAC[x[2]]));
}));

test('Progress: quests pay once, streak and freeze, camps', () => {
  Object.assign(P.S, P.blank());
  const q = P.quests();
  assert.deepEqual(q, P.quests());
  assert.deepEqual(q.map(x => x.set), [0, 1, 2]);
  times(q[0].n, () => P.count(q[0].key)); P.settle(); P.settle();
  assert.equal(P.S.xp, 30);
  const ago = n => P.dayStr(new Date(Date.now() - n * 864e5));
  Object.assign(P.S, { last: ago(2), streak: 5, freezes: 1 }); P.addXP(1);
  assert.deepEqual([P.S.streak, P.S.freezes], [6, 0]);
  Object.assign(P.S, { last: ago(3), streak: 5, freezes: 1 }); P.addXP(1);
  assert.equal(P.S.streak, 1);
  for (const m of ['digit', 'switch', 'grid']) P.record(m, true, 1, 8);
  assert(P.S.camps.base && !P.S.camps.ridge);
  assert.equal(P.nextCamp(), 1);
});

test('Backups: old saves survive, hostile values do not', () => {
  const old = P.clean({ xp: 900, streak: 4, stats: { digit: { n: 10, c: 8, best: 7 } }, stories: [{ t: 'A', c: '', a: 'b', r: '', f: ['LC'] }], mocks: { full: 1, sprint: 2, best: 40 }, likert: { sec: 4 } });
  assert.deepEqual([old.xp, old.stats.digit.best, old.stories.length, old.mocks.best], [900, 7, 1, 40]);
  const bad = P.clean({ xp: '<img>', stats: { digit: { n: '<b>', best: '<img onerror=1>' }, evil: { n: 1 } }, stories: [{ t: 5, f: ['nope', 'constructor'] }, null], pb: { digit: '<i>' }, days: { '<x>': 1 } });
  assert(!JSON.stringify(bad).includes('<'));
  assert.deepEqual(bad.stories[0].f, []);
  assert.deepEqual(P.clean(JSON.parse(JSON.stringify(old))), old);
});

test('Sync merge: keeps offline progress from both devices without double counting', () => {
  const phone = {
    app: 'peakprep', v: 2, updatedAt: 1000,
    profile: { ...P.blank(), xp: 120, days: { '2026-12-29': 120 }, streak: 2, bestStreak: 2, last: '2026-12-29', camps: { base: '2026-12-29' }, stats: { digit: { n: 5, c: 4, best: 4 } }, stories: [{ t: 'Phone story', c: '', a: 'Did X', r: 'Won', f: ['LC'] }], pb: { digit: 12 } },
    runs: [{ t: 100, name: 'Digit', timed: true, c: 4, n: 5, L: 4, xp: 60 }],
    mistakes: [{ id: 'num.0.123', t: 100 }],
  };
  const pc = {
    app: 'peakprep', v: 2, updatedAt: 2000,
    profile: { ...P.blank(), xp: 150, days: { '2026-12-29': 80, '2026-12-30': 70 }, streak: 3, bestStreak: 3, last: '2026-12-30', camps: { base: '2026-12-28', ridge: '2026-12-30' }, stats: { digit: { n: 3, c: 3, best: 6 }, switch: { n: 4, c: 4, best: 5 } }, stories: [{ t: 'PC story', c: '', a: 'Did Y', r: '', f: ['IG'] }], pb: { digit: 10, switch: 9 } },
    runs: [{ t: 200, name: 'Switch', timed: false, c: 4, n: 4, L: 5, xp: 70 }],
    mistakes: [{ id: 'logic.0.456', t: 200 }],
  };
  const m = P.mergeSnapshots(phone, pc);
  assert.equal(m.profile.days['2026-12-29'], 120);
  assert.equal(m.profile.days['2026-12-30'], 70);
  assert.equal(m.profile.xp, 190);
  assert.equal(m.profile.streak, 3);
  assert.equal(m.profile.camps.base, '2026-12-28');
  assert.equal(m.profile.camps.ridge, '2026-12-30');
  assert.deepEqual(m.profile.stats.digit, { n: 5, c: 4, best: 6 });
  assert.equal(m.profile.pb.digit, 12);
  assert.equal(m.profile.pb.switch, 9);
  assert.equal(m.profile.stories.length, 2);
  assert.equal(m.runs.length, 2);
  assert.equal(m.mistakes.length, 2);
});
