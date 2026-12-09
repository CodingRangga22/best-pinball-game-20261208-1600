// Small seeded random helpers (mulberry32) plus the tiny math helpers every
// module shares. The staged screenshot scenes and the table's background
// detail draw from seeded streams so a given ?seed always renders the
// identical frame.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TAU = Math.PI * 2;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function lerp(a, b, t) { return a + (b - a) * t; }

export function randRange(rng, a, b) { return a + rng() * (b - a); }

export function formatScore(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
