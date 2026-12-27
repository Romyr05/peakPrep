// SVG pictures built from puzzle data.
const SHAPES = {
  square: '<rect x="8" y="8" width="24" height="24" rx="2" fill="#d9363e"/>',
  triangle: '<polygon points="20,6 35,33 5,33" fill="#f2b200"/>',
  cross: '<path d="M15 6h10v9h9v10h-9v9H15v-9H6V15h9z" fill="#1f7ae0"/>',
  circle: '<circle cx="20" cy="20" r="14" fill="#15935b"/>',
  star: '<polygon points="20,3 24.9,14.2 37,15.3 27.9,23.4 30.6,35.4 20,29.1 9.4,35.4 12.1,23.4 3,15.3 15.1,14.2" fill="#7b4fd0"/>',
  diamond: '<polygon points="20,3 36,20 20,37 4,20" fill="#e06a1b"/>',
  hexagon: '<polygon points="11,5 29,5 38,20 29,35 11,35 2,20" fill="#56666b"/>',
  ring: '<circle cx="20" cy="20" r="11.5" fill="none" stroke="#c2317f" stroke-width="6"/>',
};
export const symbolSVG = name => `<svg viewBox="0 0 40 40" role="img" aria-label="${name}">${SHAPES[name]}</svg>`;

const blocks = (a, w, dx = 0) => a.map((on, i) => {
  const x = (i % w) * 10 + 5 + dx, y = (i / w | 0) * 10 + 5;
  return on ? `<rect x="${x - 3.6}" y="${y - 3.6}" width="7.2" height="7.2" rx="1.4"/>` : `<circle cx="${x}" cy="${y}" r=".8"/>`;
}).join('');
export const patternSVG = (a, n) => `<svg class="pat" viewBox="-1 -1 ${n * 10 + 2} ${n * 10 + 2}"><rect class="box" x="-1" y="-1" width="${n * 10 + 2}" height="${n * 10 + 2}"/>${blocks(a, n)}</svg>`;
// Both halves in one picture with a line down the middle, as in P&G's example.
const mirrorSVG = (l, r) => `<svg class="pat tall" viewBox="0 0 84 80">${blocks(l, 4)}${blocks(r, 4, 44)}<line x1="42" y1="1" x2="42" y2="79"/></svg>`;
const linesSVG = a => {
  const dots = Array.from({ length: 9 }, (_, i) => `<circle cx="${i % 3 * 14 + 6}" cy="${(i / 3 | 0) * 14 + 6}" r="1.1"/>`).join('');
  const segs = a.map((on, i) => {
    if (!on) return '';
    const h = i < 6, x = (h ? i % 2 : (i - 6) % 3) * 14 + 6, y = (h ? i / 2 | 0 : (i - 6) / 3 | 0) * 14 + 6;
    return `<path d="M${x} ${y}${h ? 'h' : 'v'}14"/>`;
  }).join('');
  return `<svg class="pat" viewBox="0 0 40 40"><rect class="box" width="40" height="40"/>${dots}${segs}</svg>`;
};
export function taskSVG(T) {
  if (T.kind === 'mirror') return mirrorSVG(T.left, T.right);
  if (T.kind === 'rotate') return `<div class="pats">${patternSVG(T.left, 5)}${patternSVG(T.right, 5)}</div>`;
  return `<div class="pats">${linesSVG(T.left)}<b>${T.op}</b>${linesSVG(T.right)}</div><div class="pats"><b>=</b>${linesSVG(T.result)}</div>`;
}
