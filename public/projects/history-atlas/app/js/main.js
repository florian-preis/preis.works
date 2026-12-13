import { loadData } from './data.js';
import { createTimeline } from './timeline.js';
import { renderPanel } from './panel.js';

const $ = id => document.getElementById(id);

async function start() {
  const data = await loadData();
  const panel = $('panel');

  const timeline = createTimeline({
    track: $('track'),
    scroller: $('scroller'),
    regions: data.regions,
    eras: data.eras,
    onSelect(era) {
      renderPanel(panel, era, data, () => timeline.select(null));
      // Each open era has its own address, so it can be bookmarked or shared.
      const hash = era ? `#${era.id}` : '';
      if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname);
    },
  });

  $('zoom-in').onclick = () => timeline.zoomBy(1);
  $('zoom-out').onclick = () => timeline.zoomBy(-1);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && timeline.selected) timeline.select(null); });

  const fromHash = () => timeline.select(decodeURIComponent(location.hash.slice(1)));
  window.addEventListener('hashchange', fromHash);
  if (location.hash) fromHash(); else timeline.setCursor(-500);
}

start().catch(err => {
  document.querySelector('.stage').innerHTML = '<p style="padding:24px">The timeline could not load. Reload the page to try again.</p>';
  console.error(err);
});
