import { loadData } from './data.js';
import { createTimeline } from './timeline.js';
import { renderPanel } from './panel.js';
import { createSearch } from './search.js';
import { fmtRange } from './scale.js';

const $ = id => document.getElementById(id);
const TITLE = 'World history atlas';
const wide = matchMedia('(min-width: 901px)');

async function start() {
  const data = await loadData();
  const panel = $('panel');

  const timeline = createTimeline({
    track: $('track'),
    scroller: $('scroller'),
    mini: $('mini'),
    regions: data.regions,
    eras: data.eras,
    events: data.events,
    people: data.people,
    links: data.links,
    slices: data.slices,
    // The side panel covers the right of the timeline on wide screens; on narrow screens it is a sheet at the bottom.
    panelWidth: () => (wide.matches && !panel.hidden ? panel.offsetWidth : 0),
    onChange: sync,
  });

  // The address holds the selected entry (#id), so a view can be bookmarked or shared.
  function sync() {
    const id = timeline.selected;
    const hit = timeline.lookup(id);
    renderPanel(panel, hit, data, {
      onClose: () => timeline.select(null),
      onFit: x => timeline.fit(x),
      onPick: x => timeline.select(x),
    });
    document.title = hit ? `${hit.rec.name} · ${TITLE}` : TITLE;
    const hash = id ? `#${id}` : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname);
  }

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1)).split('/').filter(Boolean).pop() || null;
    if (!timeline.lookup(id)) return;
    timeline.select(id);
    timeline.fit(id);
  }

  createSearch({ input: $('q'), list: $('results'), data, timeline, fmtRange });
  $('home').onclick = () => { timeline.select(null); timeline.reset(); };
  $('zoom-in').onclick = () => timeline.zoomBy(1);
  $('zoom-out').onclick = () => timeline.zoomBy(-1);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || document.activeElement === $('q')) return;
    if (timeline.selected) timeline.select(null);
    else timeline.reset();
  });

  // Full screen: the browser's full-screen mode where it exists, and in any case the header shrinks
  // to a slim bar. The page leaves full screen only through the button or the browser's own exit.
  const root = document.documentElement;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const ICON = { off: 'M12 3h5v5M8 17H3v-5', on: 'M17 8h-5V3M3 12h5v5' };
  const setFull = on => {
    document.body.classList.toggle('full', on);
    $('full').setAttribute('aria-pressed', on);
    $('full').setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
    $('full').querySelector('path').setAttribute('d', on ? ICON.on : ICON.off);
  };
  $('full').onclick = () => {
    const on = !document.body.classList.contains('full');
    if (on) {
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      try { const p = req?.call(root, { navigationUI: 'hide' }); p?.catch?.(() => {}); } catch { /* not supported */ }
    } else if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    setFull(on);
  };
  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(t, () => { if (!fsEl()) setFull(false); });
  }
  // Opened from the home screen, the atlas already fills the screen.
  if (matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) $('full').hidden = true;

  window.addEventListener('hashchange', fromHash);
  if (location.hash) fromHash();
  else sync();
}

start().catch(err => {
  document.querySelector('.stage').innerHTML = '<p style="padding:24px">The timeline could not load. Reload the page to try again.</p>';
  console.error(err);
});
