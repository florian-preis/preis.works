// Search across eras, events, people, links, and time slices by name.
// Events and people only show in an era view, so picking one opens the era it falls in.

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ORDER = { era: 0, part: 1, event: 2, person: 3, link: 4, slice: 5 };
const KIND = { era: 'Era', part: 'Sub-period', event: 'Event', person: 'Person', link: 'Link', slice: 'Time slice' };

export function createSearch({ input, list, data, timeline, fmtRange }) {
  const entries = [
    ...data.eras.map(r => ({ type: 'era', rec: r })),
    ...data.eras.flatMap(e => (e.parts || []).filter(p => p.id).map(p => ({ type: 'part', rec: p, era: e }))),
    ...data.events.map(r => ({ type: 'event', rec: r })),
    ...data.people.map(r => ({ type: 'person', rec: r })),
    ...data.links.map(r => ({ type: 'link', rec: r })),
    ...data.slices.map(r => ({ type: 'slice', rec: r })),
  ].map(e => ({ ...e, key: fold(e.rec.name) }));
  let hits = [];
  let at = -1;

  const region = e => data.regionName[e.era?.region || e.rec.region || (e.rec.regions || [])[0] || data.era[(e.rec.eras || [])[0]]?.region] || '';

  function show() {
    const q = fold(input.value.trim());
    if (q.length < 2) { close(); return; }
    hits = entries
      .map(e => ({ e, i: e.key.indexOf(q) }))
      .filter(h => h.i >= 0)
      .sort((a, b) => (a.i === 0 ? 0 : 1) - (b.i === 0 ? 0 : 1) || ORDER[a.e.type] - ORDER[b.e.type] || a.e.rec.start - b.e.rec.start)
      .slice(0, 12)
      .map(h => h.e);
    at = hits.length ? 0 : -1;
    list.innerHTML = hits.length
      ? hits.map((e, i) => `<li role="option" id="r${i}"><button data-i="${i}">${esc(e.rec.name)}<span>${esc([KIND[e.type], region(e), fmtRange(e.rec)].filter(Boolean).join(' · '))}</span></button></li>`).join('')
      : '<li class="none">No matches</li>';
    list.hidden = false;
    mark();
  }

  function mark() {
    [...list.querySelectorAll('li[role="option"]')].forEach((li, i) => li.classList.toggle('on', i === at));
    input.setAttribute('aria-activedescendant', at >= 0 ? `r${at}` : '');
  }

  function close() { list.hidden = true; list.innerHTML = ''; hits = []; at = -1; }

  // The era an event or person belongs to: the era in its region that covers its date, states first.
  function eraFor(e) {
    const r = e.rec;
    const reg = r.region || r.regions[0];
    const y = r.end == null ? r.start : Math.round((r.start + Math.min(r.end, 2026)) / 2);
    const covering = data.eras.filter(x => x.region === reg && x.start <= y && x.end > y);
    return (covering.find(x => x.kind === 'state' || x.kind === 'modern' || x.kind === 'colonial') || covering[0])?.id || null;
  }

  function pick(e) {
    if (!e) return;
    close();
    input.value = '';
    input.blur();
    if (e.type === 'part') {
      timeline.setView(e.rec.id, true);
    } else if (e.type === 'event' || e.type === 'person') {
      const [a, b] = timeline.domain;
      const visible = timeline.view && e.rec.start <= b && (e.rec.end ?? e.rec.start) >= a;
      if (!visible) timeline.setView(eraFor(e), true);
    } else if (e.type === 'era' && timeline.view) {
      const [a, b] = timeline.domain;
      if (e.rec.end < a || e.rec.start > b) timeline.setView(null, true);
    }
    timeline.select(e.rec.id);
  }

  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  input.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!hits.length) return;
      at = (at + (ev.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      mark();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      pick(hits[at]);
    } else if (ev.key === 'Escape') {
      ev.stopPropagation();
      if (input.value) { input.value = ''; close(); } else input.blur();
    }
  });
  list.addEventListener('pointerdown', ev => {
    const b = ev.target.closest('button[data-i]');
    if (b) { ev.preventDefault(); pick(hits[+b.dataset.i]); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  document.addEventListener('keydown', ev => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if (ev.key === '/' && !typing) { ev.preventDefault(); input.focus(); }
  });
}
