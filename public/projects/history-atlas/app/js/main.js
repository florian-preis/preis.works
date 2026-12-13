import { loadData } from './data.js';
import { createTimeline } from './timeline.js';
import { renderPanel } from './panel.js';
import { createSearch } from './search.js';
import { fmtRange } from './scale.js';

const $ = id => document.getElementById(id);
const TITLE = 'World history atlas';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function start() {
  const data = await loadData();
  const panel = $('panel');
  const crumb = $('crumb');

  const timeline = createTimeline({
    track: $('track'),
    scroller: $('scroller'),
    regions: data.regions,
    eras: data.eras,
    events: data.events,
    people: data.people,
    links: data.links,
    slices: data.slices,
    onChange: sync,
  });

  // Addresses: #era-id opens an entry in the overview; #era-id/ opens that era's view;
  // #era-id/item-id opens an entry inside the era view. They can be bookmarked or shared.
  function sync() {
    const { view, selected } = timeline;
    renderPanel(panel, timeline.lookup(selected), data, {
      view,
      onClose: () => timeline.select(null),
      onView: id => timeline.setView(id),
      onPick: id => timeline.select(id),
    });
    const v = view && timeline.lookup(view);
    crumb.hidden = !v;
    crumb.innerHTML = !v ? '' : v.type === 'part'
      ? `<button class="up" data-view="${esc(v.era.id)}">${esc(v.era.name)}</button><span class="sl"> / </span>${esc(v.rec.name)}`
      : esc(v.rec.name);
    document.title = v ? `${v.rec.name} · ${TITLE}` : TITLE;
    const hash = view ? `#${view}/${selected || ''}` : selected ? `#${selected}` : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname);
  }

  function fromHash() {
    const [a, b] = decodeURIComponent(location.hash.slice(1)).split('/');
    timeline.setView(b === undefined ? null : a, true);
    timeline.select((b === undefined ? a : b) || null);
  }

  createSearch({ input: $('q'), list: $('results'), data, timeline, fmtRange });
  $('home').onclick = () => timeline.setView(null);
  crumb.onclick = ev => { const b = ev.target.closest('[data-view]'); if (b) timeline.setView(b.dataset.view); };
  $('zoom-in').onclick = () => timeline.zoomBy(1);
  $('zoom-out').onclick = () => timeline.zoomBy(-1);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || document.activeElement === $('q')) return;
    if (timeline.selected) timeline.select(null);
    else if (timeline.view && timeline.root && timeline.root !== timeline.view) timeline.setView(timeline.root);
    else if (timeline.view) timeline.setView(null);
  });

  window.addEventListener('hashchange', fromHash);
  if (location.hash) fromHash();
  else { timeline.setCursor(-500); sync(); }
}

start().catch(err => {
  document.querySelector('.stage').innerHTML = '<p style="padding:24px">The timeline could not load. Reload the page to try again.</p>';
  console.error(err);
});
