// Puzzle logic only: no DOM in here, so `node --test` can check it.

let rng = Math.random;
export const rnd = () => rng();
export const R = n => Math.floor(rng() * n);
export const pick = a => a[R(a.length)];
export const shuffle = a => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = R(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Run fn with a repeatable random sequence (mulberry32). Same seed, same result:
// it lets us store a missed question as one number, and pick the same daily quests all day.
export function seeded(seed, fn) {
  const old = rng;
  let s = seed >>> 0;
  rng = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try { return fn(); } finally { rng = old; }
}

/* ---------- Digit ---------- */
// Aon's official digitChallenge PDF goes up to four gaps.
export const gapsAt = L => (L < 3 ? 2 : L < 6 ? 3 : 4);

// × binds first: collapse products into terms, then add and subtract the terms.
export function evalEq(nums, ops) {
  const terms = [nums[0]], signs = [];
  ops.forEach((op, i) => {
    if (op === '×') terms[terms.length - 1] *= nums[i + 1];
    else { signs.push(op); terms.push(nums[i + 1]); }
  });
  return signs.reduce((sum, s, i) => (s === '+' ? sum + terms[i + 1] : sum - terms[i + 1]), terms[0]);
}
export function digitGen(L) {
  const k = gapsAt(L), allowed = L < 2 ? ['+'] : L < 4 ? ['+', '−'] : ['+', '−', '×'];
  for (;;) {
    const sol = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, k);
    const ops = Array.from({ length: k - 1 }, () => pick(allowed));
    if (L >= 6 && !ops.includes('×')) ops[R(ops.length)] = '×';
    const target = evalEq(sol, ops);
    if (target >= 0 && target <= 150) return { ops, target, sol };
  }
}
export const digitOk = (P, fill) => new Set(fill).size === P.sol.length && fill.every(Boolean) && evalEq(fill, P.ops) === P.target;
export function digitBack(fill, sel) {
  const next = fill.slice();
  let i = sel;
  if (!next[i]) {
    const last = next.findLastIndex(Boolean);
    if (last < 0) return { fill: next, sel: i };
    i = last;
  }
  next[i] = 0;
  return { fill: next, sel: i };
}
export const eqText = (nums, ops) => nums.map((n, i) => n + (i < ops.length ? ` ${ops[i]} ` : '')).join('');

/* ---------- Switch ---------- */
export const SYMBOLS = ['square', 'triangle', 'cross', 'circle', 'star', 'diamond', 'hexagon', 'ring'];
export const SERIES_AT = 5; // level where a second, joined branch appears
export const applyCode = (row, code) => code.map(d => row[d - 1]);
const scramble = () => { let p; do p = shuffle([1, 2, 3, 4]); while (p.join('') === '1234'); return p; };

export function switchGen(L) {
  const top = shuffle(SYMBOLS).slice(0, 4), ans = scramble();
  const type = L < SERIES_AT ? 'single' : L < 10 ? 'second' : 'first'; // which branch is unknown
  const known = type === 'single' ? null : scramble();
  const mid = type === 'single' ? null : applyCode(top, type === 'second' ? known : ans);
  const out = type === 'single' ? applyCode(top, ans) : applyCode(mid, type === 'second' ? ans : known);
  // P&G: "Within the tube there are three different branches".
  const opts = [ans];
  while (opts.length < 3) {
    const d = ans.slice();
    if (rnd() < 0.65) { const [i, j] = shuffle([0, 1, 2, 3]); [d[i], d[j]] = [d[j], d[i]]; } else d.splice(0, 4, ...shuffle(d));
    if (!opts.some(o => o.join('') === d.join(''))) opts.push(d);
  }
  return { top, ans, type, known, mid, out, opts: shuffle(opts) };
}
export function switchWhy(P) {
  const code = P.ans.join('');
  if (P.type === 'single') return `The first symbol out is the ${P.out[0]}, which started in position ${P.ans[0]}, so the code starts with ${P.ans[0]}. Full code: ${code}.`;
  if (P.type === 'second') return `Apply ${P.known.join('')} first. The middle row is ${P.mid.join(', ')}. The ${P.out[0]} comes out first and sat in middle position ${P.ans[0]}, so the answer is ${code}.`;
  return `Work backwards through ${P.known.join('')}. The middle row must be ${P.mid.join(', ')}. The ${P.mid[0]} came from top position ${P.ans[0]}, so the answer is ${code}.`;
}

/* ---------- Grid ---------- */
export const dotsAt = L => Math.min(5, 2 + Math.floor((L - 1) / 2));

// 16 scattered holes (percent positions): a 4×4 lattice pushed around until it stops looking like one.
// Jitter stays within ±5% x / ±4% y so adjacent holes keep ≥14% separation (~40px on a 320px phone).
export const holesGen = () => Array.from({ length: 16 }, (_, i) => ({
  x: 14 + (i % 4) * 24 + (rnd() * 10 - 5), y: 14 + (i / 4 | 0) * 24 + (rnd() * 8 - 4),
}));

// Patterns are flat boolean arrays, row by row, w cells wide.
export const same = (a, b) => a.every((v, i) => v === b[i]);
export const mirror = (a, w) => a.map((_, i) => a[(i / w | 0) * w + (w - 1 - i % w)]);
export const rotate = (a, n, times = 1) => {
  for (; times > 0; times--) { const b = a; a = b.map((_, i) => b[(n - 1 - i % n) * n + (i / n | 0)]); }
  return a;
};
const count = a => a.filter(Boolean).length;
const cells = (n, density) => Array.from({ length: n }, () => rnd() < density);
const flip = (a, k) => { a = a.slice(); shuffle([...a.keys()]).slice(0, k).forEach(i => { a[i] = !a[i]; }); return a; };

// A shape whose 4 rotations and 4 mirrored rotations are all different, so "rotated or mirrored?" has one answer.
export function chiral(n, density) {
  for (;;) {
    const a = cells(n * n, density);
    if (count(a) <= n) continue;
    const rots = [0, 1, 2, 3].map(k => rotate(a, n, k)), mirs = rots.map(r => mirror(r, n));
    if (new Set([...rots, ...mirs].map(String)).size === 8) return { rots, mirs };
  }
}

// One yes/no task. kind: 'mirror' (round 1), 'rotate' (round 2), 'combine' (round 3).
export function taskGen(kind, L = 1) {
  const yes = rnd() < 0.5;
  if (kind === 'mirror') { // each half is 4 wide × 8 tall; easy levels use 2×2 blocks, like P&G's example
    const coarse = L < 4;
    const grow = a => (coarse ? Array.from({ length: 32 }, (_, i) => a[(i / 8 | 0) * 2 + (i % 4 / 2 | 0)]) : a);
    let a; do a = cells(coarse ? 8 : 32, 0.45); while (count(a) < (coarse ? 3 : 10) || (coarse && count(a) > 6));
    const right = mirror(a, coarse ? 2 : 4);
    return { kind, yes, left: grow(a), right: grow(yes ? right : flip(right, coarse || L > 7 ? 1 : 2)), why: yes ? 'Every row on the right is the left row reversed.' : 'At least one block breaks the mirror.' };
  }
  if (kind === 'rotate') {
    const { rots, mirs } = chiral(5, 0.36), k = 1 + R(3);
    return { kind, yes, left: rots[0], right: yes ? rots[k] : pick(mirs), why: yes ? `It is the same pattern turned ${k * 90}° clockwise.` : 'It is a mirrored copy. No rotation can produce it.' };
  }
  // 12 line segments on 3×3 dots: 0–5 horizontal, 6–11 vertical
  const op = pick(['+', '−']);
  let a, b, c;
  do {
    a = cells(12, op === '+' ? 0.35 : 0.6);
    b = a.map(v => (op === '+' ? rnd() < 0.35 : v && rnd() < 0.45));
    c = a.map((v, i) => (op === '+' ? v || b[i] : v && !b[i]));
  } while (count(a) < 2 || count(b) < 2 || count(c) < 2);
  return { kind, yes, op, left: a, right: b, result: yes ? c : flip(c, 1), why: yes ? `Every line matches after you ${op === '+' ? 'add' : 'remove'} the second box.` : 'One line is wrong in the bottom box.' };
}
