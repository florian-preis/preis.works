import { NOW, START, logScale, linearScale, fmt, fmtRange } from './scale.js';

const ZOOM = [1, 1.6, 2.5, 4, 6.5, 10, 16];
const HEAD = 22;       // region name above its rows
const MIN_LABEL = 110; // a label may run past a short bar up to this width
// Row height and approximate character width (13px or 12px Inter) for each kind of item.
const GROUP = {
  era: { row: 32, char: 7.1 },
  part: { row: 24, char: 6.7 },
  event: { row: 24, char: 6.7 },
  person: { row: 24, char: 6.7 },
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const endOf = r => (r.end == null ? r.start : r.end);
const byStart = (a, b) => a.start - b.start || endOf(b) - endOf(a);

// The era view shows the era plus a margin on each side.
export function periodOf(e) {
  const pad = Math.max(10, Math.round((Math.min(e.end, NOW) - e.start) * 0.08));
  return [Math.max(START, e.start - pad), Math.min(NOW, e.end + pad)];
}

export function createTimeline({ track, scroller, regions, eras, events, people, links, slices, onChange }) {
  const all = new Map();
  for (const r of eras) all.set(r.id, { type: 'era', rec: r });
  for (const r of events) all.set(r.id, { type: 'event', rec: r });
  for (const r of people) all.set(r.id, { type: 'person', rec: r });
  for (const r of links) all.set(r.id, { type: 'link', rec: r });
  for (const r of slices) all.set(r.id, { type: 'slice', rec: r });
  for (const e of eras) for (const p of e.parts || []) if (p.id) all.set(p.id, { type: 'part', rec: p, era: e });

  // view: the era or sub-period being looked at (null for the overview); root: its era.
  const s = { W: 0, zi: 0, back: 0, cy: -500, sel: null, view: null, root: null, sc: logScale, els: [] };
  const px = y => s.sc.toFrac(y) * s.W;
  const inView = r => endOf(r) >= s.sc.a && r.start <= s.sc.b;

  // Levels of detail: events and people carry a rank (1 headline, 2 notable, 3 detail).
  // Opening an era shows rank 1; each zoom step of about 2.2 times reveals the next rank.
  // A sub-period view starts zoomed in relative to its era, so it shows more at once.
  function maxRank() {
    if (!s.root) return 0;
    const [ra, rb] = periodOf(s.root);
    const base = (rb - ra) / Math.max(scroller.clientWidth, 960);
    const cur = (s.sc.b - s.sc.a) / s.W;
    return 1 + Math.max(0, Math.floor(Math.log(base / cur) / Math.log(2.2) + 0.35));
  }

  // Places items in as few rows as possible without overlapping bars or labels.
  function pack(list, type, top) {
    const g = GROUP[type];
    const rows = [];
    const html = list.map(it => {
      const point = it.end == null;
      const x0 = px(it.start);
      const x1 = px(endOf(it));
      let x = Math.max(0, x0);
      let w = Math.max(3, Math.min(s.W, x1) - x);
      if (point) { x = x0 - 4; w = 8; }
      const lw = Math.min(it.name.length * g.char + 4, Math.max(w, MIN_LABEL));
      let row = rows.findIndex(edge => edge <= x);
      if (row < 0) { row = rows.length; rows.push(0); }
      rows[row] = Math.max(x + w, x + lw) + 14;
      const cls = [
        'it', type, it.cls, point && 'pt',
        !point && (it.startApprox || x0 < 0) && 'fs',
        !point && (it.endApprox || x1 > s.W) && 'fe',
        s.sel === it.key && 'sel',
      ].filter(Boolean).join(' ');
      return `<button class="${cls}" data-id="${esc(it.key)}" data-x="${x}" data-w="${w}" data-lw="${lw}" data-s="${it.start}" data-e="${endOf(it)}" style="left:${x}px;top:${top + row * g.row}px;width:${w}px" aria-label="${esc(it.name)}, ${esc(fmtRange(it))}"><span class="lb" style="max-width:${lw}px">${esc(it.name)}</span><span class="ln"></span></button>`;
    }).join('');
    return { html, h: rows.length * g.row };
  }

  function render() {
    s.W = Math.round(Math.max(scroller.clientWidth, 960) * ZOOM[s.zi]);
    const tk = s.sc.ticks(s.W);
    const edge = x => (x < 30 ? ' first' : x > s.W - 30 ? ' last' : '');
    // Time slices sit on the axis as small markers at their anchor dates.
    const marks = slices.filter(sl => sl.start >= s.sc.a && sl.start <= s.sc.b)
      .map(sl => `<button class="sk${s.sel === sl.id ? ' sel' : ''}" data-id="${esc(sl.id)}" style="left:${px(sl.start)}px" aria-label="${esc(sl.name)}" title="${esc(sl.name)}"></button>`).join('');
    let html = `<div class="axis">${tk.map(([y, x]) => `<span class="tk${edge(x)}" style="left:${x}px">${esc(fmt(y))}</span>`).join('')}${marks}<span class="ctag" id="ctag"></span></div>`;
    html += tk.map(([, x]) => `<div class="gl" style="left:${x}px"></div>`).join('');

    const mr = maxRank();
    const shown = x => (x.rank || 1) <= mr || x.id === s.sel;
    for (const r of regions) {
      const own = eras.filter(e => e.region === r.id && inView(e)).sort(byStart);
      let top = HEAD;
      let body = '';
      let hidden = 0;
      const add = (list, type) => {
        if (!list.length) return;
        const p = pack(list, type, top);
        body += p.html;
        top += p.h + (type === 'era' ? 2 : 4);
      };
      add(own.map(e => ({ ...e, key: e.id, cls: `k-${e.kind}` })), 'era');
      if (s.view) {
        add(own.flatMap(e => (e.parts || []).map(p => ({ ...p, key: p.id || e.id }))).filter(inView).sort(byStart), 'part');
        const evs = events.filter(e => e.regions.includes(r.id) && inView(e));
        const pps = people.filter(p => p.region === r.id && inView(p));
        hidden = evs.filter(x => !shown(x)).length + pps.filter(x => !shown(x)).length;
        add(evs.filter(shown).map(e => ({ ...e, key: e.id, cls: `t-${e.type}` })).sort(byStart), 'event');
        add(pps.filter(shown).map(p => ({ ...p, key: p.id })).sort(byStart), 'person');
      }
      const h = Math.max(top, HEAD + (s.view ? 8 : 32));
      const more = hidden ? `<span class="more" title="${hidden} more when zoomed in">+${hidden}</span>` : '';
      html += `<section class="lane" style="height:${h}px"><h2 class="rname">${esc(r.name)}${more}</h2>${body}</section>`;
    }
    html += '<div class="cur" id="cur"></div><svg class="links" id="links" aria-hidden="true"></svg>';

    track.style.width = `${s.W}px`;
    track.classList.toggle('period', !!s.view);
    track.innerHTML = html;
    s.els = [...track.querySelectorAll('.it')].map(el => ({
      el, lb: el.firstChild, id: el.dataset.id,
      x: +el.dataset.x, w: +el.dataset.w, lw: +el.dataset.lw, s: +el.dataset.s, e: +el.dataset.e,
    }));
    placeCursor();
    drawLinks();
  }

  // Links between regions are drawn only for the open era (all its links) or the open link:
  // a thin vertical line at a year inside the link's span, with a dot on each era it connects.
  function drawLinks() {
    const svg = track.querySelector('#links');
    if (!svg) return;
    const hit = all.get(s.sel);
    const shown = hit?.type === 'link' ? [hit.rec] : hit?.type === 'era' ? links.filter(l => l.eras.includes(hit.rec.id)) : [];
    const linked = new Set(shown.flatMap(l => l.eras));
    for (const it of s.els) it.el.classList.toggle('lk', linked.has(it.id) && it.id !== s.sel && it.el.classList.contains('era'));
    const base = track.getBoundingClientRect();
    const pos = id => {
      const el = track.querySelector(`.it.era[data-id="${CSS.escape(id)}"]`);
      if (!el) return null;
      const r = el.querySelector('.ln').getBoundingClientRect();
      return { y: r.top - base.top + r.height / 2, x0: r.left - base.left, x1: r.right - base.left };
    };
    const fr = y => s.sc.toFrac(y);
    let out = '';
    // Several links of one era are spread across the part of the era they share, so their lines do not overlap.
    shown.forEach((l, i) => {
      let a = Math.max(l.start, s.sc.a);
      let b = Math.min(l.end, NOW, s.sc.b);
      if (hit.type === 'era') { a = Math.max(a, hit.rec.start); b = Math.min(b, hit.rec.end, NOW); }
      if (a > b) return;
      const t = hit.type === 'era' ? (i + 1) / (shown.length + 1) : 0.5;
      const x = px(s.sc.fromFrac(fr(a) + (fr(b) - fr(a)) * t));
      const pts = l.eras.map(pos).filter(Boolean);
      if (pts.length < 2) return;
      const ys = pts.map(p => p.y);
      out += `<g class="lk-${l.type}"><title>${esc(l.name)}</title><line x1="${x}" x2="${x}" y1="${Math.min(...ys)}" y2="${Math.max(...ys)}"/>`;
      for (const p of pts) {
        const cx = Math.max(p.x0, Math.min(p.x1, x));
        if (cx !== x) out += `<line class="reach" x1="${x}" x2="${cx}" y1="${p.y}" y2="${p.y}"/>`;
        out += `<circle cx="${cx}" cy="${p.y}" r="3.5"/>`;
      }
      out += '</g>';
    });
    svg.classList.toggle('one', hit?.type === 'link');
    svg.setAttribute('height', 0);
    svg.setAttribute('width', s.W);
    svg.setAttribute('height', track.scrollHeight);
    svg.innerHTML = out;
  }

  // Names of the items under the date line move next to it, so the line reads as a list of what was happening.
  function placeLabels() {
    const sl = scroller.scrollLeft;
    const cx = px(s.cy);
    for (const it of s.els) {
      const on = it.e > it.s && it.s <= s.cy && it.e > s.cy;
      it.el.classList.toggle('on', on);
      let off = Math.max(0, sl + 24 - it.x);
      if (on) off = Math.max(off, cx + 8 - it.x);
      off = Math.min(off, Math.max(0, it.w - it.lw));
      it.lb.style.transform = off ? `translateX(${off}px)` : '';
    }
  }

  function placeCursor() {
    const x = px(s.cy);
    const cur = track.querySelector('#cur');
    const tag = track.querySelector('#ctag');
    if (!cur) return;
    cur.style.left = `${x}px`;
    tag.style.left = `${x}px`;
    tag.textContent = fmt(s.cy);
    placeLabels();
  }

  const visible = x => x > scroller.scrollLeft + 40 && x < scroller.scrollLeft + scroller.clientWidth - 40;

  function setCursor(y, center = false) {
    s.cy = s.sc.snap(Math.min(NOW - 1, s.sc.b, Math.max(s.sc.a, y)));
    placeCursor();
    if (center || !visible(px(s.cy))) scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
  }

  function select(id, quiet = false) {
    const hit = all.get(id);
    s.sel = hit ? id : null;
    // An item hidden at this level of detail is drawn once it is selected.
    if (s.view && hit && (hit.type === 'event' || hit.type === 'person') && inView(hit.rec) && !s.els.some(it => it.id === id)) render();
    for (const it of s.els) it.el.classList.toggle('sel', it.id === s.sel);
    for (const m of track.querySelectorAll('.sk')) m.classList.toggle('sel', m.dataset.id === s.sel);
    if (hit && inView(hit.rec)) {
      const r = hit.rec;
      if (r.end == null) setCursor(r.start);
      else if (!(r.start <= s.cy && r.end > s.cy)) {
        const a = Math.max(r.start, s.sc.a);
        const b = Math.min(r.end, NOW, s.sc.b);
        setCursor(s.sc.fromFrac((s.sc.toFrac(a) + s.sc.toFrac(b)) / 2));
      }
    }
    drawLinks();
    if (!quiet) onChange();
  }

  // Switches between the overview (view = null), the view of an era, and the view of one of its sub-periods.
  function setView(id, quiet = false) {
    const hit = all.get(id);
    const rec = hit && (hit.type === 'era' || hit.type === 'part') ? hit.rec : null;
    const next = rec ? id : null;
    if (next === s.view) return;
    if (!s.view) s.back = s.zi;
    s.view = next;
    s.root = rec ? (hit.type === 'part' ? hit.era : rec) : null;
    if (rec) {
      const [a, b] = periodOf(rec);
      s.sc = linearScale(a, b);
      s.zi = 0;
      if (!(s.cy >= a && s.cy <= b)) s.cy = s.sc.snap((rec.start + Math.min(rec.end, NOW)) / 2);
    } else {
      s.sc = logScale;
      s.zi = s.back;
    }
    render();
    scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
    placeLabels();
    if (!quiet) onChange();
  }

  function zoomBy(dir, anchor) {
    const zi = Math.min(ZOOM.length - 1, Math.max(0, s.zi + dir));
    if (zi === s.zi) return;
    const ax = anchor ?? (visible(px(s.cy)) ? px(s.cy) - scroller.scrollLeft : scroller.clientWidth / 2);
    const f = (scroller.scrollLeft + ax) / s.W;
    s.zi = zi;
    render();
    scroller.scrollLeft = f * s.W - ax;
    placeLabels();
  }

  const yAt = ev => s.sc.fromFrac((ev.clientX - track.getBoundingClientRect().left) / s.W);
  let dragging = false;
  track.addEventListener('pointerdown', ev => {
    const it = ev.target.closest('.it, .sk');
    if (it) { select(it.dataset.id); return; }
    if (ev.target.closest('.rname')) return;
    dragging = ev.pointerType === 'mouse';
    if (dragging) track.setPointerCapture(ev.pointerId);
    setCursor(yAt(ev));
  });
  track.addEventListener('pointermove', ev => { if (dragging) setCursor(yAt(ev)); });
  track.addEventListener('pointerup', () => { dragging = false; });
  track.addEventListener('dblclick', ev => {
    const it = ev.target.closest('.it.era, .it.part');
    if (it && all.has(it.dataset.id)) setView(it.dataset.id);
  });
  track.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      const step = (ev.shiftKey ? 60 : 12) * (ev.key === 'ArrowLeft' ? -1 : 1);
      setCursor(s.sc.fromFrac(s.sc.toFrac(s.cy) + step / s.W));
    } else if (ev.key === '+' || ev.key === '=') zoomBy(1);
    else if (ev.key === '-') zoomBy(-1);
    else if (ev.key === 'Enter' && ['era', 'part'].includes(all.get(s.sel)?.type)) setView(s.sel);
  });
  scroller.addEventListener('scroll', () => requestAnimationFrame(placeLabels), { passive: true });
  scroller.addEventListener('wheel', ev => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    zoomBy(ev.deltaY < 0 ? 1 : -1, ev.clientX - scroller.getBoundingClientRect().left);
  }, { passive: false });

  let lastWidth = 0;
  const resize = new ResizeObserver(() => {
    if (scroller.clientWidth === lastWidth) return;
    lastWidth = scroller.clientWidth;
    const f = (scroller.scrollLeft + scroller.clientWidth / 2) / (s.W || 1);
    render();
    scroller.scrollLeft = f * s.W - scroller.clientWidth / 2;
    placeLabels();
  });
  resize.observe(scroller);

  render();
  return {
    select,
    setView,
    setCursor,
    zoomBy,
    lookup: id => all.get(id) || null,
    get selected() { return s.sel; },
    get view() { return s.view; },
    get root() { return s.root ? s.root.id : null; },
    get domain() { return [s.sc.a, s.sc.b]; },
  };
}
