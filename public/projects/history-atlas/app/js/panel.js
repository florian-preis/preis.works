import { fmtRange } from './scale.js';

// Section headings by kind of entry, in reading order. Entries carry only the sections that apply.
const SECTIONS = {
  era: [
    ['origins', 'Origins'], ['significance', 'Why it matters'], ['power', 'Power'], ['economy', 'Economy'],
    ['society', 'Society'], ['belief', 'Belief'], ['knowhow', 'Know-how'], ['contacts', 'Contacts'], ['ending', 'End and legacy'],
  ],
  part: [
    ['politics', 'Politics'], ['society', 'Economy and society'], ['culture', 'Culture and belief'],
    ['turning', 'Turning points'], ['transition', 'Transition'],
  ],
  event: [
    ['background', 'Background'], ['causes', 'Causes'], ['course', 'Course'], ['outcome', 'Outcome'],
    ['consequences', 'Consequences'], ['evidence', 'Evidence'], ['debates', 'Debates'],
  ],
  person: [
    ['origins', 'Origins'], ['career', 'Career'], ['deeds', 'Works and deeds'], ['ideas', 'Ideas'],
    ['circle', 'Allies and rivals'], ['death', 'Death'], ['legacy', 'Legacy'], ['evidence', 'Evidence'],
  ],
};

export const EVENT_TYPES = {
  war: 'War', battle: 'Battle', treaty: 'Treaty', law: 'Law', politics: 'Politics', invention: 'Invention',
  building: 'Building', religion: 'Religion', voyage: 'Voyage', migration: 'Migration', epidemic: 'Epidemic',
  revolution: 'Revolution', genocide: 'Genocide', disaster: 'Disaster', climate: 'Climate', culture: 'Culture',
};

export const LINK_TYPES = {
  trade: 'Trade', conquest: 'Conquest', migration: 'Migration', ideas: 'Ideas', exchange: 'Exchange', conflict: 'Conflict',
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const list = a => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')}, and ${a.at(-1)}`);

function cite(src) {
  const where = [src.publisher, src.year].filter(Boolean).join(', ');
  const title = src.url ? `<a href="${esc(src.url)}" rel="noopener">${esc(src.title)}</a>` : esc(src.title);
  return `${esc(src.author)}, <i>${title}</i>. ${esc(where)}.`;
}

// A time slice: what each region looked like at one date, in timeline order.
function renderSlice(panel, rec, data, onClose) {
  const srcs = (rec.sources || []).map(id => data.source[id]).filter(Boolean);
  panel.innerHTML = `
    ${HEAD}
    <h2>${esc(rec.name)}</h2>
    <p class="meta">World population ${esc(rec.population)}</p>
    ${data.regions.filter(r => rec.regions[r.id]).map(r => `<h3>${esc(r.name)}</h3><p>${esc(rec.regions[r.id])}</p>`).join('')}
    ${srcs.length ? `<div class="src">Sources<ol>${srcs.map(x => `<li>${cite(x)}</li>`).join('')}</ol></div>` : ''}`;
  open(panel, onClose);
}

// Artefact pictures with their credit. A picture that fails to load is removed rather than shown broken.
function figures(media) {
  return (media || []).map(m => `
    <figure class="fig">
      <img src="${esc(m.src)}" alt="${esc(m.title)}" loading="lazy" decoding="async" onerror="this.parentNode.remove()">
      <figcaption>${esc(m.title)}, ${esc(m.date)}<span><a href="${esc(m.link)}" rel="noopener">${esc(m.credit)}</a>. ${esc(m.licence)}.</span></figcaption>
    </figure>`).join('');
}

// A list of entries that open when clicked: the links of an era, or the eras of a link.
function picks(items, sub) {
  return `<ul class="picks">${items.map(r => `<li><button data-pick="${esc(r.id)}">${esc(r.name)}</button><span>${esc(sub(r))}</span></li>`).join('')}</ul>`;
}

// hit is { type: 'era' | 'part' | 'event' | 'person' | 'link' | 'slice', rec } or null; a part also carries its era.
export function renderPanel(panel, hit, data, { onClose, onFit, onPick }) {
  if (!hit) { panel.hidden = true; panel.innerHTML = ''; return; }
  const { type, rec } = hit;
  if (type === 'slice') return renderSlice(panel, rec, data, onClose);
  const range = fmtRange(rec);
  const regionsOf = ids => list([...new Set(ids.map(id => data.era[id]?.region))].filter(Boolean).map(r => data.regionName[r]));
  const meta = type === 'era' ? [data.regionName[rec.region], range]
    : type === 'part' ? [`Part of ${hit.era.name}`, range]
    : type === 'event' ? [EVENT_TYPES[rec.type], list(rec.regions.map(r => data.regionName[r])), range]
    : type === 'link' ? [LINK_TYPES[rec.type], regionsOf(rec.eras), range]
    : [rec.role, data.regionName[rec.region], rec.span === 'reign' ? `reigned ${range}` : range];
  const conn = type === 'era' ? data.links.filter(l => l.eras.includes(rec.id)) : [];
  const joined = type === 'link' ? rec.eras.map(id => data.era[id]).filter(Boolean) : [];
  const sec = rec.sections || {};
  const body = (SECTIONS[type] || []).filter(([k]) => sec[k]).map(([k, label]) => `<h3>${label}</h3><p>${esc(sec[k])}</p>`).join('');
  // Eras list their sub-periods and headline events and people; sub-periods list what falls within them.
  const within = (r, region, maxRank) => {
    const hits = x => x.start <= r.end && (x.end ?? x.start) >= r.start && (x.rank || 1) <= maxRank;
    return {
      evs: data.events.filter(x => x.regions.includes(region) && hits(x)).sort((a, b) => a.start - b.start),
      pps: data.people.filter(x => x.region === region && hits(x)).sort((a, b) => a.start - b.start),
    };
  };
  const scope = type === 'era' ? within(rec, rec.region, 1) : type === 'part' ? within(rec, hit.era.region, 2) : null;
  const subs = type === 'era' ? (rec.parts || []).filter(p => p.id) : [];
  const media = rec.media || [];
  const srcs = (rec.sources || []).map(id => data.source[id]).filter(Boolean);
  panel.innerHTML = `
    ${HEAD}
    <h2>${esc(rec.name)}</h2>
    <p class="meta">${meta.filter(Boolean).map(esc).join(' · ')}</p>
    ${type !== 'link' ? '<button class="go" id="go">Zoom to fit</button>' : ''}
    ${rec.summary ? `<p class="sum">${esc(rec.summary)}</p>` : ''}
    ${figures(media.slice(0, 1))}
    ${rec.parties ? `<h3>Sides</h3><p>${esc(list(rec.parties[0]))} against ${esc(list(rec.parties[1]))}</p>` : ''}
    ${body}
    ${subs.length ? `<h3>Sub-periods</h3>${picks(subs, p => fmtRange(p))}` : ''}
    ${scope?.evs.length ? `<h3>${type === 'era' ? 'Key events' : 'Events'}</h3>${picks(scope.evs, x => fmtRange(x))}` : ''}
    ${scope?.pps.length ? `<h3>${type === 'era' ? 'Key people' : 'People'}</h3>${picks(scope.pps, x => x.role)}` : ''}
    ${figures(media.slice(1))}
    ${conn.length ? `<h3>Connections</h3>${picks(conn, l => `${LINK_TYPES[l.type]}, ${fmtRange(l)}`)}` : ''}
    ${joined.length ? `<h3>Connects</h3>${picks(joined, e => `${data.regionName[e.region]}, ${fmtRange(e)}`)}` : ''}
    ${rec.misconception ? `<div class="note"><h3>Common misconception</h3><p>${esc(rec.misconception)}</p></div>` : ''}
    ${rec.debate && !sec.debates ? `<h3>Still debated</h3><p>${esc(rec.debate)}</p>` : ''}
    ${srcs.length ? `<div class="src">Sources<ol>${srcs.map(x => `<li>${cite(x)}</li>`).join('')}</ol></div>` : ''}`;
  open(panel, onClose);
  const go = panel.querySelector('#go');
  if (go) go.onclick = () => onFit(rec.id);
  for (const b of panel.querySelectorAll('[data-pick]')) b.onclick = () => onPick(b.dataset.pick);
}

// The close button sits in a bar that stays at the top while the panel scrolls; on the bottom sheet
// the bar also carries a grab handle.
const HEAD = '<div class="phead"><span class="grab" aria-hidden="true"></span><button class="close" id="close" aria-label="Close">×</button></div>';

// Shows the panel. It closes with the button, Esc, a tap on the timeline, a swipe to the right
// (side panel) or a downward drag on its top bar (bottom sheet).
function open(panel, onClose) {
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.querySelector('#close').onclick = onClose;
  if (panel.dataset.wired) { panel.onClose = onClose; return; }
  panel.dataset.wired = '1';
  panel.onClose = onClose;
  let g = null;
  panel.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'mouse') return;
    g = { x: ev.clientX, y: ev.clientY, top: panel.scrollTop, head: !!ev.target.closest('.phead') };
  });
  panel.addEventListener('pointermove', ev => {
    if (!g) return;
    const dx = ev.clientX - g.x;
    const dy = ev.clientY - g.y;
    const sheet = matchMedia('(max-width: 900px)').matches;
    const off = sheet ? (g.head || g.top <= 0) && dy > 0 ? dy : 0 : dx > 0 && Math.abs(dx) > Math.abs(dy) ? dx : 0;
    panel.style.transform = off ? (sheet ? `translateY(${off}px)` : `translateX(${off}px)`) : '';
    g.off = off;
  });
  const up = () => {
    if (!g) return;
    const done = (g.off || 0) > 90;
    panel.style.transform = '';
    g = null;
    if (done) panel.onClose();
  };
  panel.addEventListener('pointerup', up);
  panel.addEventListener('pointercancel', up);
}
