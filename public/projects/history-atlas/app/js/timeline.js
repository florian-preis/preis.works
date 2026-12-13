import { NOW, START, OFFSET, fmt, fmtRange } from './scale.js';

// One zoomable timeline. Position follows the log of years before present, so the whole of human
// history fits on one screen; zooming in narrows the window and the scale becomes nearly linear
// locally. What is drawn depends on the zoom and on the place in time: eras always, sub-periods once
// their era is wide enough, and events and people in three levels of detail as they get room.
// Rows are packed from what is on screen only, so a crowded century elsewhere leaves no gaps here.

const T = y => -Math.log(NOW + OFFSET - y);
const Y = t => NOW + OFFSET - Math.exp(-t);
const T0 = T(START);
const T1 = T(NOW);
const MIN_YPP = 0.012;  // deepest zoom, in years per pixel
const HEAD = 26;        // region name above its rows
const MIN_LABEL = 200;  // a label may run past a short bar up to this width
const PART_AT = 300;    // era width (px) at which its sub-periods appear
const RANK_AT = [0, 560, 1300, 2800]; // room (px) needed for events and people of rank 1, 2, 3
const coarse = matchMedia('(pointer: coarse)').matches;
const GROUP = coarse ? {
  era: { row: 40, char: 8.4 }, part: { row: 32, char: 7.9 }, event: { row: 32, char: 7.9 }, person: { row: 32, char: 7.9 },
} : {
  era: { row: 34, char: 7.4 }, part: { row: 26, char: 6.9 }, event: { row: 26, char: 6.9 }, person: { row: 26, char: 6.9 },
};
const TICK_STEPS = [50000, 10000, 5000, 1000, 500, 100, 50, 10, 5, 1]; // each divides the one before, so steps never mix oddly
const MINI_TICKS = [-50000, -20000, -10000, -5000, -3000, -1000, 1, 1000, 1500, 1800, 1900, 2000];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const endOf = r => (r.end == null ? r.start : Math.min(r.end, NOW));
const byStart = (a, b) => a.start - b.start || endOf(b) - endOf(a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = k => 1 - (1 - k) ** 3;

export function createTimeline({ track, scroller, mini, regions, eras, events, people, links, slices, panelWidth, onChange }) {
  const all = new Map();
  for (const r of eras) all.set(r.id, { type: 'era', rec: r });
  for (const r of events) all.set(r.id, { type: 'event', rec: r });
  for (const r of people) all.set(r.id, { type: 'person', rec: r });
  for (const r of links) all.set(r.id, { type: 'link', rec: r });
  for (const r of slices) all.set(r.id, { type: 'slice', rec: r });
  for (const e of eras) for (const p of e.parts || []) if (p.id) all.set(p.id, { type: 'part', rec: p, era: e });

  // The era an event or person belongs to in a region: the era there that overlaps it most.
  const home = new Map();
  const homeOf = (rec, region) => {
    const key = rec.id + '|' + region;
    if (!home.has(key)) {
      const a = rec.start;
      const b = Math.max(endOf(rec), a + 1);
      let best = null;
      let bestOv = -Infinity;
      for (const e of eras) {
        if (e.region !== region) continue;
        const ov = Math.min(b, endOf(e)) - Math.max(a, e.start);
        if (ov > bestOv || (ov === bestOv && best && endOf(e) - e.start < endOf(best) - best.start)) { best = e; bestOv = ov; }
      }
      home.set(key, best);
    }
    return home.get(key);
  };

  const s = { v0: T0, v1: T1, W: 0, sel: null, cy: -500, eraPos: new Map(), anim: 0 };
  const X = y => ((T(clamp(y, START, NOW)) - s.v0) / (s.v1 - s.v0)) * s.W;
  const yAtX = x => Y(s.v0 + (x / s.W) * (s.v1 - s.v0));
  const ypp = y => ((s.v1 - s.v0) / s.W) * (NOW + OFFSET - y);
  const usable = () => s.W - (s.sel ? panelWidth() : 0);
  const minSpanAt = y => (MIN_YPP * s.W) / (NOW + OFFSET - y);

  // Room an event or person has: the on-screen width of its era, capped by a window that scales with
  // how long ago it was, so that very long eras do not unlock their details at the overview.
  function room(rec, region) {
    const e = homeOf(rec, region);
    const mid = (rec.start + endOf(rec)) / 2;
    const cap = 0.6 * (NOW + OFFSET - mid);
    const w1 = X(Math.min(NOW, mid + cap / 2)) - X(mid - cap / 2);
    const w2 = e ? X(endOf(e)) - X(e.start) : w1;
    return Math.min(w1, w2);
  }
  const shown = (rec, region) => rec.id === s.sel || room(rec, region) >= RANK_AT[rec.rank || 1];

  // Places items in as few rows as possible without overlapping bars or labels.
  function pack(list, type, top) {
    const g = GROUP[type];
    const rows = [];
    const html = list.map(it => {
      const point = it.end == null;
      const x0 = X(it.start);
      const x1 = X(endOf(it));
      let x = Math.max(-2, x0);
      let w = Math.max(3, Math.min(s.W + 2, x1) - x);
      if (point) { x = x0 - 5; w = 10; }
      const lw = Math.min(it.name.length * g.char + 6, Math.max(w, MIN_LABEL));
      const lx = Math.max(x, 8);
      let row = rows.findIndex(edge => edge <= x);
      if (row < 0) { row = rows.length; rows.push(-Infinity); }
      rows[row] = Math.max(x + w, lx + lw) + 14;
      const y = top + row * g.row;
      if (type === 'era') s.eraPos.set(it.key, { x0: x, x1: x + w, y: y + (coarse ? 27 : 24) });
      const on = !point && it.start <= s.cy && endOf(it) > s.cy;
      const cls = [
        'it', type, point && 'pt', on && 'on',
        !point && (it.startApprox || x0 < -2) && 'fs',
        !point && (it.endApprox || x1 > s.W + 2) && 'fe',
        s.sel === it.key && 'sel',
      ].filter(Boolean).join(' ');
      const shift = lx - x;
      return `<button class="${cls}" data-id="${esc(it.key)}" style="left:${x}px;top:${y}px;width:${w}px" aria-label="${esc(it.name)}, ${esc(fmtRange(it))}"><span class="lb" style="max-width:${lw}px${shift > 0 ? `;transform:translateX(${shift}px)` : ''}">${esc(it.name)}</span><span class="ln"></span></button>`;
    }).join('');
    return { html, h: rows.length * g.row };
  }

  // Year labels: round numbers first, as many as fit.
  function ticks() {
    const ya = yAtX(0);
    const yb = yAtX(s.W);
    const gap = coarse ? 96 : 88;
    const xs = [];
    const out = [];
    const free = x => xs.every(v => Math.abs(v - x) >= gap);
    for (const st of TICK_STEPS) {
      if ((yb - ya) / st > 4000) continue;
      for (let y = Math.ceil(ya / st) * st; y <= yb; y += st) {
        const yy = y === 0 ? 1 : y;
        if (yy > NOW) break;
        const x = X(yy);
        // A label at this step only where its neighbours at the same step are far enough away.
        if (x < 0 || x > s.W || X(Math.min(NOW, yy + st)) - x < gap || !free(x)) continue;
        xs.push(x);
        out.push([yy, x]);
      }
    }
    return out.sort((a, b) => a[1] - b[1]);
  }

  function render() {
    s.W = scroller.clientWidth;
    if (!s.W) return;
    s.eraPos.clear();
    const inView = r => X(endOf(r)) >= -40 && X(r.start) <= s.W + 40;
    const tk = ticks();
    const edge = x => (x < 34 ? ' first' : x > s.W - 34 ? ' last' : '');
    // Time slices (the world at one date) sit on the axis as small globes.
    const marks = slices.filter(sl => X(sl.start) >= 6 && X(sl.start) <= s.W - 6)
      .map(sl => `<button class="sk${s.sel === sl.id ? ' sel' : ''}" data-id="${esc(sl.id)}" style="left:${X(sl.start)}px" aria-label="${esc(sl.name)}" title="${esc(sl.name)}"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><ellipse cx="8" cy="8" rx="2.6" ry="6.2"/><path d="M1.8 8h12.4"/></svg></button>`).join('');
    const cx = X(s.cy);
    const cyIn = cx >= 0 && cx <= s.W;
    const tagX = clamp(cx, 0, s.W);
    const tagDir = cx < 0 ? ' left first' : cx > s.W ? ' right last' : cx < 60 ? ' first' : cx > s.W - 60 ? ' last' : '';
    let html = `<div class="axis">${tk.map(([y, x]) => `<span class="tk${edge(x)}" style="left:${x}px">${esc(fmt(y))}</span>`).join('')}${marks}<button class="ctag${tagDir}" id="ctag" style="left:${tagX}px" aria-label="Date line at ${esc(fmt(s.cy))}">${esc(fmt(s.cy))}</button></div>`;
    html += tk.map(([, x]) => `<div class="gl" style="left:${x}px"></div>`).join('');

    regions.forEach((r, ri) => {
      const own = eras.filter(e => e.region === r.id && inView(e)).sort(byStart);
      let top = HEAD;
      let body = '';
      const add = (list, type) => {
        if (!list.length) return;
        const p = pack(list, type, top);
        body += p.html;
        top += p.h + (type === 'era' ? 2 : 6);
      };
      add(own.map(e => ({ ...e, key: e.id })), 'era');
      const wide = own.filter(e => (e.parts || []).some(p => p.id === s.sel) || room({ id: e.id, start: e.start, end: e.end }, r.id) >= PART_AT);
      add(wide.flatMap(e => (e.parts || []).filter(p => p.id).map(p => ({ ...p, key: p.id }))).filter(inView).sort(byStart), 'part');
      add(events.filter(e => e.regions.includes(r.id) && inView(e) && shown(e, r.id)).map(e => ({ ...e, key: e.id })).sort(byStart), 'event');
      add(people.filter(p => p.region === r.id && inView(p) && shown(p, r.id)).map(p => ({ ...p, key: p.id })).sort(byStart), 'person');
      html += `<section class="lane${ri % 2 ? ' alt' : ''}" style="height:${top + 10}px"><h2 class="rname">${esc(r.name)}</h2>${body}</section>`;
    });
    html += `<div class="cur${cyIn ? '' : ' off'}" id="cur" style="left:${cx}px"></div><svg class="links" id="links" aria-hidden="true"></svg>`;
    track.innerHTML = html;
    drawLinks();
    drawMini();
  }

  // Links between regions are drawn for the selected era (all its links) or the selected link.
  function drawLinks() {
    const svg = track.querySelector('#links');
    const hit = all.get(s.sel);
    const list = hit?.type === 'link' ? [hit.rec] : hit?.type === 'era' ? links.filter(l => l.eras.includes(hit.rec.id)) : [];
    const linked = new Set(list.flatMap(l => l.eras));
    for (const el of track.querySelectorAll('.it.era')) el.classList.toggle('lk', linked.has(el.dataset.id) && el.dataset.id !== s.sel);
    const laneTop = [...track.querySelectorAll('.lane')].map(l => l.offsetTop);
    const pos = id => {
      const e = all.get(id)?.rec;
      const p = s.eraPos.get(id);
      if (!e || !p) return null;
      return { ...p, y: p.y + laneTop[regions.findIndex(r => r.id === e.region)] };
    };
    let out = '';
    list.forEach((l, i) => {
      let a = l.start;
      let b = Math.min(l.end, NOW);
      if (hit.type === 'era') { a = Math.max(a, hit.rec.start); b = Math.min(b, endOf(hit.rec)); }
      if (a > b) return;
      const k = hit.type === 'era' ? (i + 1) / (list.length + 1) : 0.5;
      const x = clamp(((T(a) + (T(b) - T(a)) * k - s.v0) / (s.v1 - s.v0)) * s.W, 0, s.W);
      const pts = l.eras.map(pos).filter(Boolean);
      if (pts.length < 2) return;
      const ys = pts.map(p => p.y);
      out += `<g><title>${esc(l.name)}</title><line x1="${x}" x2="${x}" y1="${Math.min(...ys)}" y2="${Math.max(...ys)}"/>`;
      for (const p of pts) {
        const px = clamp(x, p.x0, p.x1);
        if (px !== x) out += `<line class="reach" x1="${x}" x2="${px}" y1="${p.y}" y2="${p.y}"/>`;
        out += `<circle cx="${px}" cy="${p.y}" r="4"/>`;
      }
      out += '</g>';
    });
    svg.classList.toggle('one', hit?.type === 'link');
    svg.setAttribute('width', s.W);
    svg.setAttribute('height', track.scrollHeight);
    svg.innerHTML = out;
  }

  // The strip under the header shows all of history, where eras are, and the part on screen.
  let miniBuilt = 0;
  function drawMini() {
    if (!mini) return;
    const w = mini.clientWidth;
    const mx = y => ((T(y) - T0) / (T1 - T0)) * w;
    if (miniBuilt !== w) {
      miniBuilt = w;
      let last = -Infinity;
      const tk = MINI_TICKS.filter(y => { const x = mx(y); if (x - last < 62 || x > w - 34) return false; last = x; return true; });
      mini.innerHTML = `<div class="mband">${eras.map(e => `<i style="left:${mx(e.start)}px;width:${Math.max(1, mx(endOf(e)) - mx(e.start))}px"></i>`).join('')}</div>${tk.map(y => `<span style="left:${mx(y)}px">${esc(fmt(y))}</span>`).join('')}<div class="win" id="win"></div>`;
    }
    const win = mini.querySelector('#win');
    const a = ((s.v0 - T0) / (T1 - T0)) * w;
    const b = ((s.v1 - T0) / (T1 - T0)) * w;
    win.style.left = `${a}px`;
    win.style.width = `${Math.max(8, b - a)}px`;
    mini.classList.toggle('all', b - a > w - 2);
  }

  // Viewport changes keep the window inside the whole range.
  function setWindow(v0, v1) {
    const span = v1 - v0;
    if (span >= T1 - T0) { v0 = T0; v1 = T1; } else {
      if (v0 < T0) { v0 = T0; v1 = T0 + span; }
      if (v1 > T1) { v1 = T1; v0 = T1 - span; }
    }
    s.v0 = v0;
    s.v1 = v1;
  }
  function windowAround(ta, ax, span) {
    const ns = clamp(span, minSpanAt(Y(ta)), T1 - T0);
    return [ta - (ax / s.W) * ns, ta - (ax / s.W) * ns + ns];
  }
  function zoomAt(f, ax) {
    const ta = s.v0 + (ax / s.W) * (s.v1 - s.v0);
    setWindow(...windowAround(ta, ax, (s.v1 - s.v0) / f));
    render();
  }
  function panBy(dx) {
    const d = (dx / s.W) * (s.v1 - s.v0);
    setWindow(s.v0 - d, s.v1 - d);
    render();
  }
  function animateTo([v0, v1], ms = 380) {
    cancelAnimationFrame(s.anim);
    const a0 = s.v0;
    const a1 = s.v1;
    const t0 = performance.now();
    const step = now => {
      const k = ease(Math.min(1, (now - t0) / ms));
      setWindow(a0 + (v0 - a0) * k, a1 + (v1 - a1) * k);
      render();
      if (k < 1) s.anim = requestAnimationFrame(step);
    };
    s.anim = requestAnimationFrame(step);
  }

  // Zooms so that a record fills the part of the screen not covered by the side panel.
  function fit(id) {
    const hit = all.get(id);
    if (!hit || hit.type === 'slice') return;
    let a = hit.rec.start;
    let b = endOf(hit.rec);
    if (hit.type !== 'link' && hit.rec.end == null) {
      const e = homeOf(hit.rec, hit.rec.region || hit.rec.regions[0]);
      const w = e ? Math.max(20, (endOf(e) - e.start) / 3) : 50;
      a -= w / 2;
      b += w / 2;
    }
    const ta = T(Math.max(START, a));
    const tb = T(Math.min(NOW, Math.max(b, a + 2)));
    const roomPx = Math.max(320, s.W - panelWidth());
    const span = clamp(((tb - ta) * s.W) / (0.84 * roomPx), minSpanAt(Math.min(NOW, b)), T1 - T0);
    const v0 = (ta + tb) / 2 - (roomPx / 2 / s.W) * span;
    animateTo([v0, v0 + span]);
  }

  // Brings a record on screen if none of it is visible, keeping the zoom.
  function reveal(rec) {
    const x0 = X(rec.start);
    const x1 = X(endOf(rec));
    const r = usable();
    if (x1 >= 24 && x0 <= r - 24) return;
    const mid = (T(rec.start) + T(endOf(rec))) / 2;
    const span = s.v1 - s.v0;
    const v0 = mid - (r / 2 / s.W) * span;
    animateTo([v0, v0 + span]);
  }

  // The date line: items it crosses are highlighted. Its year is rounded to suit the zoom.
  function setCursor(y) {
    const step = [1, 5, 10, 50, 100, 500, 1000].find(st => st >= ypp(y) * 3) || 1000;
    s.cy = clamp(Math.round(y / step) * step, START, NOW - 1) || 1;
    render();
  }

  function select(id, quiet = false) {
    const hit = all.get(id);
    s.sel = hit ? id : null;
    render();
    if (hit && hit.type !== 'link' && hit.type !== 'slice') reveal(hit.rec);
    if (!quiet) onChange();
  }

  // Input. One finger or a mouse drags the timeline sideways; vertical drags scroll the lanes.
  // Two fingers pinch to zoom. A tap selects an item; a tap on empty space closes the side panel or,
  // when it is closed, moves the date line there. A double tap zooms in; on an item, it fits the item.
  const ptrs = new Map();
  let gesture = null;
  let lastTap = { t: 0, x: 0, id: null };
  let fling = 0;
  const local = ev => ev.clientX - scroller.getBoundingClientRect().left;

  scroller.addEventListener('pointerdown', ev => {
    if (ev.button > 0) return;
    cancelAnimationFrame(fling);
    cancelAnimationFrame(s.anim);
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ptrs.size === 1) {
      const onTag = !!ev.target.closest('#ctag');
      const now = performance.now();
      gesture = { kind: onTag ? 'tag' : 'tap', x0: ev.clientX, y0: ev.clientY, t0: now, lastX: ev.clientX, lastT: now, vx: 0, target: ev.target, type: ev.pointerType, top: scroller.scrollTop };
      if (onTag) { scroller.setPointerCapture(ev.pointerId); ev.preventDefault(); }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      gesture = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2 };
      for (const id of ptrs.keys()) { try { scroller.setPointerCapture(id); } catch { /* pointer already gone */ } }
    }
  });
  scroller.addEventListener('pointermove', ev => {
    if (!ptrs.has(ev.pointerId) || !gesture) return;
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const g = gesture;
    if (g.kind === 'pinch') {
      if (ptrs.size !== 2) return;
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const span = s.v1 - s.v0;
      const shift = ((mx - g.mx) / s.W) * span;
      setWindow(s.v0 - shift, s.v1 - shift);
      zoomAt(d / g.d, mx - scroller.getBoundingClientRect().left);
      g.d = d;
      g.mx = mx;
      return;
    }
    if (g.kind === 'tag') { setCursor(yAtX(local(ev))); return; }
    const dx = ev.clientX - g.x0;
    const dy = ev.clientY - g.y0;
    if (g.kind === 'tap' && Math.hypot(dx, dy) > 8) {
      if (Math.abs(dx) >= Math.abs(dy) * 0.8 || g.type === 'mouse') {
        g.kind = 'pan';
        try { scroller.setPointerCapture(ev.pointerId); } catch { /* pointer already gone */ }
      } else g.kind = 'scroll';
    }
    if (g.kind === 'pan') {
      const now = performance.now();
      const step = ev.clientX - g.lastX;
      g.vx = 0.8 * (step / Math.max(1, now - g.lastT)) + 0.2 * g.vx;
      g.lastX = ev.clientX;
      g.lastT = now;
      panBy(step);
      if (g.type === 'mouse') scroller.scrollTop = g.top - dy;
    }
  });
  const end = ev => {
    if (!ptrs.has(ev.pointerId)) return;
    ptrs.delete(ev.pointerId);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'pinch' || g.kind === 'done') { gesture = ptrs.size ? { kind: 'done' } : null; return; }
    gesture = null;
    if (ev.type === 'pointercancel') return;
    // A quick flick keeps the timeline moving for a moment.
    if (g.kind === 'pan' && Math.abs(g.vx) > 0.15 && performance.now() - g.lastT < 80) {
      let v = g.vx * 16;
      const go = () => { v *= 0.93; if (Math.abs(v) < 0.4) return; panBy(v); fling = requestAnimationFrame(go); };
      fling = requestAnimationFrame(go);
      return;
    }
    if (g.kind !== 'tap' || performance.now() - g.t0 > 600) return;
    const it = g.target.closest?.('.it, .sk');
    const x = local(ev);
    const now = performance.now();
    if (it) {
      const id = it.dataset.id;
      if (lastTap.id === id && now - lastTap.t < 380) { lastTap = { t: 0 }; fit(id); return; }
      lastTap = { t: now, x, id };
      select(id);
      return;
    }
    if (g.target.closest?.('#ctag')) return;
    if (now - lastTap.t < 320 && !lastTap.id && Math.abs(x - lastTap.x) < 30) {
      lastTap = { t: 0 };
      const ta = s.v0 + (x / s.W) * (s.v1 - s.v0);
      animateTo(windowAround(ta, x, (s.v1 - s.v0) / 2.5), 300);
      return;
    }
    lastTap = { t: now, x, id: null };
    if (s.sel) select(null);
    else setCursor(yAtX(x));
  };
  scroller.addEventListener('pointerup', end);
  scroller.addEventListener('pointercancel', end);
  // Keyboard: Enter or Space on a focused item selects it; arrows move the view; + and − zoom.
  track.addEventListener('click', ev => {
    if (ev.detail !== 0) return;
    const it = ev.target.closest('.it, .sk');
    if (it) select(it.dataset.id);
  });
  track.addEventListener('keydown', ev => {
    const k = ev.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { ev.preventDefault(); panBy((k === 'ArrowLeft' ? 1 : -1) * s.W * 0.15); }
    else if (k === '+' || k === '=') zoomBy(1);
    else if (k === '-') zoomBy(-1);
  });

  // Wheel: ctrl or a trackpad pinch zooms; sideways scrolling pans; plain vertical scrolling scrolls the lanes.
  scroller.addEventListener('wheel', ev => {
    if (ev.ctrlKey) {
      ev.preventDefault();
      // A mouse wheel notch (about 100) zooms by about 1.35; a trackpad pinch sends small steps.
      zoomAt(Math.exp(-ev.deltaY * (Math.abs(ev.deltaY) > 40 ? 0.003 : 0.012)), local(ev));
    } else if (ev.shiftKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {
      ev.preventDefault();
      panBy(-(ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX));
    }
  }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, ev => ev.preventDefault());

  // The minimap: tap to centre the view there, drag to move it.
  if (mini) {
    let dragging = false;
    const moveTo = ev => {
      const r = mini.getBoundingClientRect();
      const tm = T0 + ((ev.clientX - r.left) / r.width) * (T1 - T0);
      const span = s.v1 - s.v0;
      setWindow(tm - span / 2, tm + span / 2);
      render();
    };
    mini.addEventListener('pointerdown', ev => { dragging = true; mini.setPointerCapture(ev.pointerId); cancelAnimationFrame(s.anim); moveTo(ev); });
    mini.addEventListener('pointermove', ev => { if (dragging) moveTo(ev); });
    mini.addEventListener('pointerup', () => { dragging = false; });
    mini.addEventListener('pointercancel', () => { dragging = false; });
  }

  // Zoom buttons keep the selected item in place if it is on screen, otherwise the date line, otherwise the centre.
  function zoomBy(dir) {
    const it = track.querySelector('.it.sel');
    let ax = usable() / 2;
    if (it) {
      const r = it.getBoundingClientRect();
      const m = r.left + Math.min(r.width, 200) / 2 - scroller.getBoundingClientRect().left;
      if (m > 0 && m < usable()) ax = m;
    } else if (X(s.cy) > 0 && X(s.cy) < s.W) ax = X(s.cy);
    const ta = s.v0 + (ax / s.W) * (s.v1 - s.v0);
    animateTo(windowAround(ta, ax, (s.v1 - s.v0) / (dir > 0 ? 1.8 : 1 / 1.8)), 260);
  }

  new ResizeObserver(() => { if (scroller.clientWidth !== s.W) render(); }).observe(scroller);
  if (mini) new ResizeObserver(() => { miniBuilt = 0; drawMini(); }).observe(mini);
  render();

  return {
    select,
    fit,
    zoomBy,
    reset: () => animateTo([T0, T1]),
    setCursor: y => { s.cy = y; render(); },
    lookup: id => all.get(id) || null,
    get selected() { return s.sel; },
    get zoomed() { return s.v1 - s.v0 < T1 - T0 - 1e-6; },
  };
}
