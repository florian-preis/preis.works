import { NOW, START, logScale, linearScale, fmt, fmtRange } from './scale.js';

const MAX_ZOOM = 16;   // the overview can be stretched up to 16 times its fitted width
const STEP = 1.6;      // one press of + or −
const HEAD = 22;       // region name above its rows
const MIN_LABEL = 200; // a label may run past a short bar up to this width, so most names show in full
const coarse = matchMedia('(pointer: coarse)').matches;
// Row height and approximate character width for each kind of item. Touch screens get taller rows.
const GROUP = coarse ? {
  era: { row: 38, char: 8.4 },
  part: { row: 32, char: 7.9 },
  event: { row: 32, char: 7.9 },
  person: { row: 32, char: 7.9 },
} : {
  era: { row: 32, char: 7.1 },
  part: { row: 24, char: 6.7 },
  event: { row: 24, char: 6.7 },
  person: { row: 24, char: 6.7 },
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const endOf = r => (r.end == null ? r.start : r.end);
const byStart = (a, b) => a.start - b.start || endOf(b) - endOf(a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// The era view shows the era plus a margin on each side.
export function periodOf(e) {
  const pad = Math.max(10, Math.round((Math.min(e.end, NOW) - e.start) * 0.08));
  return [Math.max(START, e.start - pad), Math.min(NOW, e.end + pad)];
}

export function createTimeline({ track, scroller, regions, eras, events, people, links, slices, onChange }) {
  const stage = scroller.parentElement;
  const all = new Map();
  for (const r of eras) all.set(r.id, { type: 'era', rec: r });
  for (const r of events) all.set(r.id, { type: 'event', rec: r });
  for (const r of people) all.set(r.id, { type: 'person', rec: r });
  for (const r of links) all.set(r.id, { type: 'link', rec: r });
  for (const r of slices) all.set(r.id, { type: 'slice', rec: r });
  for (const e of eras) for (const p of e.parts || []) if (p.id) all.set(p.id, { type: 'part', rec: p, era: e });

  // base: fitted width, taken from the whole stage so that opening the side panel never rescales the timeline.
  // f: stretch of the overview. view: the era or sub-period looked at (null for the overview); root: its era.
  const s = { base: 0, W: 0, f: 1, backF: 1, cy: -500, sel: null, view: null, root: null, sc: logScale, els: [] };
  const baseWidth = () => Math.max(stage.clientWidth, 960);
  const px = y => s.sc.toFrac(y) * s.W;
  const inView = r => endOf(r) >= s.sc.a && r.start <= s.sc.b;

  // Levels of detail: events and people carry a rank (1 headline, 2 notable, 3 detail).
  // The era view at its fitted width shows rank 1; each zoom step of about 2.2 times reveals the next rank.
  function maxRank() {
    if (!s.root) return 0;
    const [ra, rb] = periodOf(s.root);
    const fitted = (rb - ra) / s.base;
    const cur = (s.sc.b - s.sc.a) / s.W;
    return 1 + Math.max(0, Math.floor(Math.log(fitted / cur) / Math.log(2.2) + 0.35));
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
    const tk = s.sc.ticks(s.W);
    const edge = x => (x < 30 ? ' first' : x > s.W - 30 ? ' last' : '');
    // Time slices sit on the axis as small markers at their anchor dates.
    const marks = slices.filter(sl => sl.start >= s.sc.a && sl.start <= s.sc.b)
      .map(sl => `<button class="sk${s.sel === sl.id ? ' sel' : ''}" data-id="${esc(sl.id)}" style="left:${px(sl.start)}px" aria-label="${esc(sl.name)}" title="${esc(sl.name)}"></button>`).join('');
    let html = `<div class="axis">${tk.map(([y, x]) => `<span class="tk${edge(x)}" style="left:${x}px">${esc(fmt(y))}</span>`).join('')}${marks}<span class="ctag" id="ctag" title="Drag to move the date line"></span></div>`;
    html += tk.map(([, x]) => `<div class="gl" style="left:${x}px"></div>`).join('');

    const mr = maxRank();
    const shown = x => (x.rank || 1) <= mr || x.id === s.sel;
    for (const r of regions) {
      const own = eras.filter(e => e.region === r.id && inView(e)).sort(byStart);
      let top = HEAD;
      let body = '';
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
        add(evs.filter(shown).map(e => ({ ...e, key: e.id, cls: `t-${e.type}` })).sort(byStart), 'event');
        add(pps.filter(shown).map(p => ({ ...p, key: p.id })).sort(byStart), 'person');
      }
      const h = Math.max(top, HEAD + (s.view ? 8 : 32));
      html += `<section class="lane" style="height:${h}px"><h2 class="rname">${esc(r.name)}</h2>${body}</section>`;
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

  // Items under the date line are highlighted. Labels of bars that start off screen slide along
  // so that they stay readable; they never jump to the date line.
  function placeLabels() {
    const sl = scroller.scrollLeft;
    for (const it of s.els) {
      it.el.classList.toggle('on', it.e > it.s && it.s <= s.cy && it.e > s.cy);
      const off = Math.min(Math.max(0, sl + 24 - it.x), Math.max(0, it.w - it.lw));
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
    s.cy = s.sc.snap(clamp(y, s.sc.a, Math.min(NOW - 1, s.sc.b)));
    placeCursor();
    if (center) scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
  }

  // Scrolls an item into view only if none of it is on screen. The date line stays where it is.
  function reveal(rec) {
    if (!inView(rec)) return;
    const x0 = px(Math.max(rec.start, s.sc.a));
    const x1 = px(Math.min(endOf(rec), s.sc.b));
    const l = scroller.scrollLeft;
    const r = l + scroller.clientWidth;
    if (x1 < l + 24 || x0 > r - 24) scroller.scrollLeft = (x0 + x1) / 2 - scroller.clientWidth / 2;
  }

  function select(id, quiet = false) {
    const hit = all.get(id);
    s.sel = hit ? id : null;
    // An item hidden at this level of detail is drawn once it is selected.
    if (s.view && hit && (hit.type === 'event' || hit.type === 'person') && inView(hit.rec) && !s.els.some(it => it.id === id)) {
      const l = scroller.scrollLeft;
      render();
      scroller.scrollLeft = l;
    }
    for (const it of s.els) it.el.classList.toggle('sel', it.id === s.sel);
    for (const m of track.querySelectorAll('.sk')) m.classList.toggle('sel', m.dataset.id === s.sel);
    if (hit && hit.type !== 'slice' && hit.type !== 'link') reveal(hit.rec);
    drawLinks();
    if (!quiet) onChange();
  }

  // Switches between the overview (view = null), the view of an era, and the view of one of its sub-periods.
  function setView(id, quiet = false) {
    const hit = all.get(id);
    const rec = hit && (hit.type === 'era' || hit.type === 'part') ? hit.rec : null;
    const next = rec ? id : null;
    if (next === s.view) return;
    if (!s.view) s.backF = s.f;
    s.view = next;
    s.root = rec ? (hit.type === 'part' ? hit.era : rec) : null;
    if (rec) {
      const [a, b] = periodOf(rec);
      s.sc = linearScale(a, b);
      s.W = s.base;
      if (!(s.cy >= a && s.cy <= b)) s.cy = s.sc.snap((rec.start + Math.min(rec.end, NOW)) / 2);
    } else {
      s.sc = logScale;
      s.f = s.backF;
      s.W = Math.round(s.base * s.f);
    }
    render();
    scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
    placeLabels();
    if (!quiet) onChange();
  }

  // Zooms by factor f around a point ax pixels from the left edge of the visible timeline.
  // In the overview the log scale is stretched. In an era view, zooming in stretches the era;
  // zooming out past its fitted width widens the dates shown, so the era can be seen in its wider
  // context without leaving it or losing the selection.
  function zoomAt(f, ax) {
    if (!s.W) return;
    if (!s.view) {
      const nf = clamp(s.f * f, 1, MAX_ZOOM);
      if (Math.abs(nf - s.f) < 1e-6) return;
      const frac = (scroller.scrollLeft + ax) / s.W;
      s.f = nf;
      s.W = Math.round(s.base * nf);
      render();
      scroller.scrollLeft = frac * s.W - ax;
    } else {
      const [pa, pb] = periodOf(all.get(s.view).rec);
      const per = pb - pa;
      const widest = Math.min(NOW - START, per * 60);
      const spp = (s.sc.b - s.sc.a) / s.W;
      const nspp = clamp(spp / f, per / (s.base * MAX_ZOOM), widest / s.base);
      if (Math.abs(nspp - spp) / spp < 1e-6) return;
      const y0 = s.sc.fromFrac((scroller.scrollLeft + ax) / s.W);
      if (nspp * s.base > per) {
        const span = nspp * s.base;
        const a = clamp(y0 - ax * nspp, START, NOW - span);
        s.sc = linearScale(a, a + span);
        s.W = s.base;
        render();
        scroller.scrollLeft = 0;
      } else {
        s.sc = linearScale(pa, pb);
        s.W = Math.round(per / nspp);
        render();
        scroller.scrollLeft = (y0 - pa) / nspp - ax;
      }
    }
    placeLabels();
  }

  // Zoom buttons and keys keep the selected item in place if it is on screen, otherwise the date line, otherwise the centre.
  function anchor() {
    const it = s.els.find(x => x.id === s.sel);
    const l = scroller.scrollLeft;
    if (it) {
      const mid = clamp(it.x + Math.min(it.w, scroller.clientWidth) / 2, it.x, it.x + it.w);
      if (visible(mid)) return mid - l;
    }
    if (visible(px(s.cy))) return px(s.cy) - l;
    return scroller.clientWidth / 2;
  }
  const zoomBy = dir => zoomAt(dir > 0 ? STEP : 1 / STEP, anchor());

  // Pointer input. A tap or click selects; scrolling never does. A tap on empty space moves the
  // date line; with a mouse it can also be dragged. The date tag on the axis can be dragged by touch.
  const yAt = ev => s.sc.fromFrac((ev.clientX - track.getBoundingClientRect().left) / s.W);
  let drag = null;
  let lastType = 'mouse';
  let lastTap = { id: null, t: 0 };
  track.addEventListener('pointerdown', ev => {
    lastType = ev.pointerType;
    if (ev.target.closest('#ctag')) {
      drag = ev.pointerId;
      track.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      return;
    }
    if (ev.pointerType === 'mouse' && ev.button === 0 && !ev.target.closest('.it, .sk, .rname')) {
      drag = ev.pointerId;
      track.setPointerCapture(ev.pointerId);
      setCursor(yAt(ev));
    }
  });
  track.addEventListener('pointermove', ev => { if (drag === ev.pointerId) setCursor(yAt(ev)); });
  const release = () => { drag = null; };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.addEventListener('click', ev => {
    if (ev.target.closest('#ctag')) return;
    const it = ev.target.closest('.it, .sk');
    if (it) {
      const id = it.dataset.id;
      const now = performance.now();
      // A second tap on an era or sub-period within 400 ms opens it.
      if (lastTap.id === id && now - lastTap.t < 400 && ['era', 'part'].includes(all.get(id)?.type)) {
        lastTap = { id: null, t: 0 };
        setView(id);
        return;
      }
      lastTap = { id, t: now };
      if (id !== s.sel) select(id);
      return;
    }
    if (lastType !== 'mouse' && !ev.target.closest('.rname')) setCursor(yAt(ev));
  });
  track.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      const step = (ev.shiftKey ? 60 : 12) * (ev.key === 'ArrowLeft' ? -1 : 1);
      setCursor(s.sc.fromFrac(s.sc.toFrac(s.cy) + step / s.W));
      if (!visible(px(s.cy))) scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
    } else if (ev.key === '+' || ev.key === '=') zoomBy(1);
    else if (ev.key === '-') zoomBy(-1);
    else if (ev.key === 'Enter' && ['era', 'part'].includes(all.get(s.sel)?.type)) setView(s.sel);
  });
  scroller.addEventListener('scroll', () => requestAnimationFrame(placeLabels), { passive: true });

  // Trackpad pinch and ctrl + wheel zoom smoothly around the pointer.
  scroller.addEventListener('wheel', ev => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    zoomAt(Math.exp(-ev.deltaY * 0.01), ev.clientX - scroller.getBoundingClientRect().left);
  }, { passive: false });

  // Two-finger pinch on touch screens zooms around the fingers and pans with them.
  let pinch = null;
  let frame = 0;
  const two = t => ({
    d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY),
    x: (t[0].clientX + t[1].clientX) / 2,
    y: (t[0].clientY + t[1].clientY) / 2,
  });
  // Re-rendering replaces the elements under the fingers, and touch events keep going to those
  // detached elements, so the move and end listeners are attached to the touched elements too.
  // Each event is handled once, however many of these elements it reaches.
  let lastTs = -1;
  let targets = [];
  function onMove(ev) {
    if (!pinch || ev.touches.length !== 2 || ev.timeStamp === lastTs) return;
    lastTs = ev.timeStamp;
    ev.preventDefault();
    const g = two(ev.touches);
    pinch.f *= g.d / pinch.d;
    pinch.dx += g.x - pinch.x;
    pinch.dy += g.y - pinch.y;
    Object.assign(pinch, { d: g.d, x: g.x, y: g.y });
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!pinch) return;
      const { f, dx, dy, x } = pinch;
      pinch.f = 1; pinch.dx = 0; pinch.dy = 0;
      scroller.scrollLeft -= dx;
      scroller.scrollTop -= dy;
      if (Math.abs(f - 1) > 0.002) zoomAt(f, x - scroller.getBoundingClientRect().left);
    });
  }
  function onEnd(ev) {
    if (ev.touches.length >= 2) return;
    pinch = null;
    for (const t of targets) {
      t.removeEventListener('touchmove', onMove);
      t.removeEventListener('touchend', onEnd);
      t.removeEventListener('touchcancel', onEnd);
    }
    targets = [];
  }
  scroller.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 2) return;
    ev.preventDefault();
    pinch = { ...two(ev.touches), f: 1, dx: 0, dy: 0 };
    targets = [...new Set([...ev.touches].map(t => t.target).filter(t => t !== scroller))];
    for (const t of targets) {
      t.addEventListener('touchmove', onMove, { passive: false });
      t.addEventListener('touchend', onEnd);
      t.addEventListener('touchcancel', onEnd);
    }
  }, { passive: false });
  scroller.addEventListener('touchmove', onMove, { passive: false });
  scroller.addEventListener('touchend', onEnd);
  scroller.addEventListener('touchcancel', onEnd);
  // Safari's own page zoom would otherwise take over the gesture.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, ev => ev.preventDefault());

  // The timeline is rescaled only when the stage itself changes width (window resize, rotation),
  // not when the side panel opens or closes.
  const resize = new ResizeObserver(() => {
    const b = baseWidth();
    if (b === s.base) return;
    const old = s.base;
    s.base = b;
    const frac = (scroller.scrollLeft + scroller.clientWidth / 2) / (s.W || 1);
    if (!s.view) s.W = Math.round(b * s.f);
    else if (s.W === old) {
      const mid = (s.sc.a + s.sc.b) / 2;
      const span = (s.sc.b - s.sc.a) * b / old;
      const [pa, pb] = periodOf(all.get(s.view).rec);
      s.sc = span <= pb - pa + 1 ? linearScale(pa, pb) : linearScale(clamp(mid - span / 2, START, NOW - span), clamp(mid - span / 2, START, NOW - span) + span);
      s.W = b;
    }
    render();
    scroller.scrollLeft = frac * s.W - scroller.clientWidth / 2;
    placeLabels();
  });

  s.base = baseWidth();
  s.W = s.base;
  render();
  resize.observe(stage);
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
