import { fmtRange } from './scale.js';

// Sections every full entry can carry, in reading order.
const SECTIONS = [
  ['significance', 'Why it matters'],
  ['power', 'Power'],
  ['economy', 'Economy'],
  ['society', 'Society'],
  ['belief', 'Belief'],
  ['knowhow', 'Know-how'],
  ['contacts', 'Contacts'],
  ['ending', 'End and legacy'],
];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function cite(src) {
  const where = [src.publisher, src.year].filter(Boolean).join(', ');
  return `${esc(src.author)}, <i>${esc(src.title)}</i>. ${esc(where)}.`;
}

export function renderPanel(panel, era, data, onClose) {
  if (!era) { panel.hidden = true; panel.innerHTML = ''; return; }
  const sec = era.sections || {};
  const parts = SECTIONS.filter(([k]) => sec[k]).map(([k, label]) => `<h3>${label}</h3><p>${esc(sec[k])}</p>`).join('');
  const srcs = (era.sources || []).map(id => data.source[id]).filter(Boolean);
  panel.innerHTML = `
    <button class="close" id="close" aria-label="Close">×</button>
    <h2>${esc(era.name)}</h2>
    <p class="meta">${esc(data.regionName[era.region])} · ${esc(fmtRange(era))}</p>
    ${era.summary ? `<p class="sum">${esc(era.summary)}</p>` : ''}
    ${parts}
    ${era.misconception ? `<div class="note"><h3>Common misconception</h3><p>${esc(era.misconception)}</p></div>` : ''}
    ${era.debate ? `<h3>Still debated</h3><p>${esc(era.debate)}</p>` : ''}
    ${srcs.length ? `<div class="src">Sources<ol>${srcs.map(x => `<li>${cite(x)}</li>`).join('')}</ol></div>` : ''}`;
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.querySelector('#close').onclick = onClose;
}
