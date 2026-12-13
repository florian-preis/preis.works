import { NOW, START, toFrac, fromFrac, ticks, snap, fmt, fmtRange } from './scale.js';

const ZOOM = [1, 1.6, 2.5, 4, 6.5, 10, 16];
const ROW = 32;        // height of one row of bars
const HEAD = 22;       // region name above its bars
const MIN_LABEL = 110; // a label may run past a short bar up to this width
const CHAR = 6.9;      // approximate width of one character at 13px Inter

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createTimeline({ track, scroller, regions, eras, onSelect }) {
  const byId = Object.fromEntries(eras.map(e => [e.id, e]));
  const s = { W: 0, zi: 0, cy: -500, sel: null, els: [] };
  const px = y => toFrac(y) * s.W;

  function render() {
    s.W = Math.round(Math.max(scroller.clientWidth, 960) * ZOOM[s.zi]);
    const tk = ticks(s.W);
    let html = `<div class="axis">${tk.map(([y, x], i) => `<span class="tk${i === 0 ? ' first' : ''}" style="left:${x}px">${esc(fmt(y))}</span>`).join('')}<span class="ctag" id="ctag"></span></div>`;
    html += tk.map(([, x]) => `<div class="gl" style="left:${x}px"></div>`).join('');

    for (const r of regions) {
      const list = eras.filter(e => e.region === r.id).sort((a, b) => a.start - b.start || b.end - a.end);
      const rows = [];
      const items = list.map(e => {
        const x = px(e.start);
        const w = Math.max(3, px(e.end) - x);
        const lw = Math.min(e.name.length * CHAR + 4, Math.max(w, MIN_LABEL));
        let row = rows.findIndex(edge => edge <= x);
        if (row < 0) { row = rows.length; rows.push(0); }
        rows[row] = Math.max(x + w, x + lw) + 14;
        const cls = ['era', `k-${e.kind}`, e.startApprox ? 'fs' : '', e.endApprox ? 'fe' : '', s.sel === e.id ? 'sel' : ''].join(' ');
        return `<button class="${cls}" data-id="${esc(e.id)}" data-x="${x}" data-w="${w}" data-lw="${lw}" style="left:${x}px;top:${HEAD + row * ROW}px;width:${w}px" aria-label="${esc(e.name)}, ${esc(fmtRange(e))}"><span class="lb" style="max-width:${lw}px">${esc(e.name)}</span><span class="ln"></span></button>`;
      }).join('');
      html += `<section class="lane" style="height:${HEAD + Math.max(1, rows.length) * ROW}px"><h2 class="rname">${esc(r.name)}</h2>${items}</section>`;
    }
    html += '<div class="cur" id="cur"></div>';

    track.style.width = `${s.W}px`;
    track.innerHTML = html;
    s.els = [...track.querySelectorAll('.era')].map(el => ({ el, lb: el.firstChild, e: byId[el.dataset.id], x: +el.dataset.x, w: +el.dataset.w, lw: +el.dataset.lw }));
    placeCursor();
  }

  // Names of the eras under the date line move next to it, so the line reads as a list of what was happening.
  function placeLabels() {
    const sl = scroller.scrollLeft;
    const cx = px(s.cy);
    for (const it of s.els) {
      const on = it.e.start <= s.cy && it.e.end > s.cy;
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

  function visible(x) {
    return x > scroller.scrollLeft + 40 && x < scroller.scrollLeft + scroller.clientWidth - 40;
  }

  function setCursor(y, center = false) {
    s.cy = snap(Math.min(NOW - 1, Math.max(START, y)));
    placeCursor();
    if (center || !visible(px(s.cy))) scroller.scrollLeft = px(s.cy) - scroller.clientWidth / 2;
  }

  function select(id) {
    s.sel = byId[id] ? id : null;
    for (const it of s.els) it.el.classList.toggle('sel', it.e.id === s.sel);
    const e = byId[s.sel];
    if (e && !(e.start <= s.cy && e.end > s.cy)) {
      setCursor(fromFrac((toFrac(e.start) + toFrac(Math.min(e.end, NOW))) / 2));
    }
    onSelect(e || null);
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

  const yAt = ev => fromFrac((ev.clientX - track.getBoundingClientRect().left) / s.W);
  let dragging = false;
  track.addEventListener('pointerdown', ev => {
    const era = ev.target.closest('.era');
    if (era) { select(era.dataset.id); return; }
    if (ev.target.closest('.rname')) return;
    dragging = ev.pointerType === 'mouse';
    if (dragging) track.setPointerCapture(ev.pointerId);
    setCursor(yAt(ev));
  });
  track.addEventListener('pointermove', ev => { if (dragging) setCursor(yAt(ev)); });
  track.addEventListener('pointerup', () => { dragging = false; });
  track.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      const step = (ev.shiftKey ? 60 : 12) * (ev.key === 'ArrowLeft' ? -1 : 1);
      setCursor(fromFrac(toFrac(s.cy) + step / s.W));
    } else if (ev.key === '+' || ev.key === '=') zoomBy(1);
    else if (ev.key === '-') zoomBy(-1);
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
  return { select, setCursor, zoomBy, get selected() { return s.sel; } };
}
