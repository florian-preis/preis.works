// Logarithmic time scale: position depends on the log of years before present.
// A pure log scale puts "today" at infinity, so the present is counted as OFFSET years back.
// With OFFSET = 100, 70,000 to 10,000 BCE takes about 27% of the width, 10,000 to 3000 BCE 13%,
// 3000 BCE to 1500 CE 32%, and 1500 to today 28%.

export const NOW = 2026;
export const START = -70000;
export const OFFSET = 100;

const bp = y => NOW - y;
const A = Math.log(bp(START) + OFFSET);
const B = Math.log(OFFSET);
const clampYear = y => Math.max(START, Math.min(NOW, y));

export const toFrac = y => (A - Math.log(bp(clampYear(y)) + OFFSET)) / (A - B);
export const fromFrac = f => NOW + OFFSET - Math.exp(A - Math.max(0, Math.min(1, f)) * (A - B));

const CANDIDATES = [
  -70000, -50000, -40000, -30000, -20000, -15000, -10000, -8000, -6000, -5000, -4000, -3000,
  -2500, -2000, -1500, -1000, -500, 1, 250, 500, 750, 1000, 1250, 1500, 1600, 1700, 1750,
  1800, 1850, 1900, 1950, 2000,
];

// Ticks that fit at a given width, keeping at least minGap pixels between labels.
export function ticks(width, minGap = 84) {
  const out = [];
  let last = -Infinity;
  for (const y of CANDIDATES) {
    const x = toFrac(y) * width;
    if (x - last >= minGap) { out.push([y, x]); last = x; }
  }
  return out;
}

// Round a year to a precision that suits how far back it is.
export function snap(y) {
  const a = bp(y);
  const step = a > 20000 ? 1000 : a > 5000 ? 100 : a > 600 ? 10 : 1;
  const r = Math.round(y / step) * step;
  return r === 0 ? 1 : clampYear(r);
}

export function fmt(y) {
  y = Math.round(y);
  if (y >= NOW) return 'today';
  if (y < 0) return `${(-y).toLocaleString('en-GB')} BCE`;
  if (y < 1000) return `${Math.max(1, y)} CE`;
  return String(y);
}

export function fmtRange(e) {
  const c = flag => (flag ? 'c. ' : '');
  if (e.end >= NOW) return `${c(e.startApprox)}${fmt(e.start)} to today`;
  if (e.start < 0 && e.end < 0) {
    return `${c(e.startApprox)}${(-e.start).toLocaleString('en-GB')} to ${c(e.endApprox)}${fmt(e.end)}`;
  }
  if (e.start > 0) return `${c(e.startApprox)}${e.start} to ${c(e.endApprox)}${fmt(e.end)}`;
  return `${c(e.startApprox)}${fmt(e.start)} to ${c(e.endApprox)}${fmt(e.end)}`;
}
