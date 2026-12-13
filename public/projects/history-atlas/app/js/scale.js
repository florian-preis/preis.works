// Two time scales share one interface: { a, b, toFrac, fromFrac, ticks, snap }.
//
// The overview is logarithmic: position depends on the log of years before present.
// A pure log scale puts "today" at infinity, so the present is counted as OFFSET years back.
// With OFFSET = 100, 70,000 to 10,000 BCE takes about 27% of the width, 10,000 to 3000 BCE 13%,
// 3000 BCE to 1500 CE 32%, and 1500 to today 28%.
//
// The era view is linear over the span of one era, so durations inside it compare directly.

export const NOW = 2026;
export const START = -70000;
export const OFFSET = 100;

const bp = y => NOW - y;
const A = Math.log(bp(START) + OFFSET);
const B = Math.log(OFFSET);
const clampYear = y => Math.max(START, Math.min(NOW, y));

const CANDIDATES = [
  -70000, -50000, -40000, -30000, -20000, -15000, -10000, -8000, -6000, -5000, -4000, -3000,
  -2500, -2000, -1500, -1000, -500, 1, 250, 500, 750, 1000, 1250, 1500, 1600, 1700, 1750,
  1800, 1850, 1900, 1950, 2000,
];

export const logScale = {
  a: START,
  b: NOW,
  toFrac: y => (A - Math.log(bp(clampYear(y)) + OFFSET)) / (A - B),
  fromFrac: f => NOW + OFFSET - Math.exp(A - Math.max(0, Math.min(1, f)) * (A - B)),
  // Ticks that fit at a given width, keeping at least minGap pixels between labels.
  ticks(width, minGap = 84) {
    const out = [];
    let last = -Infinity;
    for (const y of CANDIDATES) {
      const x = this.toFrac(y) * width;
      if (x - last >= minGap) { out.push([y, x]); last = x; }
    }
    return out;
  },
  // Round a year to a precision that suits how far back it is.
  snap(y) {
    const a = bp(y);
    const step = a > 20000 ? 1000 : a > 5000 ? 100 : a > 600 ? 10 : 1;
    const r = Math.round(y / step) * step;
    return r === 0 ? 1 : clampYear(r);
  },
};

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000];

export function linearScale(a, b) {
  const span = b - a;
  return {
    a,
    b,
    toFrac: y => (y - a) / span,
    fromFrac: f => a + Math.max(0, Math.min(1, f)) * span,
    ticks(width, minGap = 84) {
      const step = STEPS.find(st => (st * width) / span >= minGap) || STEPS.at(-1);
      const out = [];
      for (let y = Math.ceil(a / step) * step; y <= b; y += step) {
        const t = y === 0 ? 1 : y;
        out.push([t, ((t - a) / span) * width]);
      }
      return out;
    },
    snap(y) {
      const step = span > 20000 ? 100 : span > 3000 ? 10 : 1;
      const r = Math.round(y / step) * step;
      return Math.max(a, Math.min(b, r === 0 ? 1 : r));
    },
  };
}

export function fmt(y) {
  y = Math.round(y);
  if (y >= NOW) return 'today';
  if (y < 0) return `${(-y).toLocaleString('en-GB')} BCE`;
  if (y < 1000) return `${Math.max(1, y)} CE`;
  return String(y);
}

// Date range of an era, event, or person. Records without an end are single dates.
export function fmtRange(e) {
  const c = flag => (flag ? 'c. ' : '');
  if (e.end == null || e.end === e.start) return `${c(e.startApprox)}${fmt(e.start)}`;
  if (e.end >= NOW) return `${c(e.startApprox)}${fmt(e.start)} to today`;
  if (e.start < 0 && e.end < 0) {
    return `${c(e.startApprox)}${(-e.start).toLocaleString('en-GB')} to ${c(e.endApprox)}${fmt(e.end)}`;
  }
  if (e.start > 0) return `${c(e.startApprox)}${e.start} to ${c(e.endApprox)}${fmt(e.end)}`;
  return `${c(e.startApprox)}${fmt(e.start)} to ${c(e.endApprox)}${fmt(e.end)}`;
}
