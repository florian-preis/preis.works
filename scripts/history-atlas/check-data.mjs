// Checks the world history atlas data: node scripts/history-atlas/check-data.mjs (or npm run history-atlas:check).
// Stops with a list of problems if anything is off.
import { readFileSync } from 'node:fs';

const dir = new URL('../../public/projects/history-atlas/app/data/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));

const regions = read('regions');
const eras = read('eras');
const sources = read('sources');
const events = read('events');
const people = read('people');
const links = read('links');
const slices = read('slices');
const problems = [];
const say = (id, msg) => problems.push(`${id}: ${msg}`);

const regionIds = new Set(regions.map(r => r.id));
const sourceIds = new Set(sources.map(s => s.id));
const kinds = new Set(['forager', 'culture', 'state', 'colonial', 'modern']);
// Section headings differ by kind of entry; the panel shows them in this order.
const SECTION_KEYS = {
  era: ['origins', 'significance', 'power', 'economy', 'society', 'belief', 'knowhow', 'contacts', 'ending'],
  part: ['politics', 'society', 'culture', 'turning', 'transition'],
  event: ['background', 'causes', 'course', 'outcome', 'consequences', 'evidence', 'debates'],
  person: ['origins', 'career', 'deeds', 'ideas', 'circle', 'death', 'legacy', 'evidence'],
};
const checkSections = (r, kind) => {
  const keys = new Set(SECTION_KEYS[kind]);
  for (const [k, v] of Object.entries(r.sections || {})) {
    if (!keys.has(k)) say(r.id, `unknown ${kind} section "${k}"`);
    if (typeof v !== 'string' || !v.trim()) say(r.id, `section "${k}" must be text`);
  }
};
const eventTypes = new Set(['war', 'battle', 'treaty', 'law', 'politics', 'invention', 'building', 'religion', 'voyage', 'migration', 'epidemic', 'revolution', 'genocide', 'disaster', 'climate', 'culture']);
const linkTypes = new Set(['trade', 'conquest', 'migration', 'ideas', 'exchange', 'conflict']);
const eraById = Object.fromEntries(eras.map(e => [e.id, e]));
const seen = new Set();

// Checks shared by eras, events, and people. Events may have no end (a single date).
function common(r, { needEnd = true, prefix = '' } = {}) {
  const id = r.id || '(no id)';
  if (!new RegExp(`^${prefix}[a-z0-9-]+$`).test(r.id || '')) say(id, `id must start with "${prefix}" and use lowercase letters, digits, and hyphens`);
  if (seen.has(r.id)) say(id, 'duplicate id');
  seen.add(r.id);
  if (!r.name) say(id, 'missing name');
  const hasEnd = r.end !== undefined;
  if (needEnd && !hasEnd) say(id, 'missing end');
  if (!Number.isInteger(r.start) || (hasEnd && !Number.isInteger(r.end))) say(id, 'years must be whole numbers');
  if (r.start === 0 || r.end === 0) say(id, 'there is no year 0');
  if (hasEnd && r.start >= r.end) say(id, 'start must be before end');
  if (r.start < -70000 || (hasEnd ? r.end : r.start) > 2026) say(id, 'dates must fall between -70000 and 2026');
  const hasText = r.summary || r.sections || r.misconception;
  if (hasText && !(r.sources || []).length) say(id, 'has text but no sources');
  for (const s of r.sources || []) if (!sourceIds.has(s)) say(id, `unknown source "${s}"`);
  const text = [r.name, r.summary, r.misconception, r.debate, r.role, ...Object.values(r.sections || {}), ...(r.parts || []).map(p => p.name), ...(r.parties || []).flat()].join(' ');
  if (/—/.test(text)) say(id, 'contains an em dash');
  for (const m of r.media || []) {
    if (!/^https:\/\//.test(m.src || '') || !m.title || !m.date || !m.credit || !m.licence || !/^https:\/\//.test(m.link || '')) say(id, 'media needs an https src and link, a title, date, credit, and licence');
  }
  if (r.rank !== undefined && ![1, 2, 3].includes(r.rank)) say(id, 'rank must be 1, 2, or 3');
  const srcs = (r.media || []).map(m => m.src);
  if (new Set(srcs).size !== srcs.length) say(id, 'same picture twice');
}

for (const e of eras) {
  common(e);
  if (!regionIds.has(e.region)) say(e.id, `unknown region "${e.region}"`);
  if (!kinds.has(e.kind)) say(e.id, `unknown kind "${e.kind}"`);
  checkSections(e, 'era');
  for (const p of e.parts || []) {
    if (!/^pt-[a-z0-9-]+$/.test(p.id || '')) say(e.id, `part "${p.name}" needs an id starting with "pt-"`);
    else if (seen.has(p.id)) say(p.id, 'duplicate id');
    seen.add(p.id);
    if ((p.summary || p.media || p.sections) && !(p.sources || []).length) say(p.id || e.id, 'part has text but no sources');
    checkSections(p, 'part');
    for (const x of p.sources || []) if (!sourceIds.has(x)) say(p.id || e.id, `unknown source "${x}"`);
    if (/—/.test([p.name, p.summary, ...Object.values(p.sections || {})].join(' '))) say(p.id || e.id, 'contains an em dash');
    for (const m of p.media || []) if (!/^https:\/\//.test(m.src || '') || !m.title || !m.credit || !m.link) say(p.id || e.id, 'part media needs src, title, credit, and link');
    if (!p.name || !Number.isInteger(p.start) || !Number.isInteger(p.end) || p.start >= p.end) say(e.id, `part "${p.name}" needs a name and whole years, start before end`);
    else if (p.end < e.start || p.start > e.end) say(e.id, `part "${p.name}" does not touch the era`);
  }
}
for (const ev of events) {
  common(ev, { needEnd: false, prefix: 'ev-' });
  if (!eventTypes.has(ev.type)) say(ev.id, `unknown type "${ev.type}"`);
  checkSections(ev, 'event');
  if (!Array.isArray(ev.regions) || !ev.regions.length) say(ev.id, 'needs at least one region');
  for (const r of ev.regions || []) if (!regionIds.has(r)) say(ev.id, `unknown region "${r}"`);
  if (ev.parties && !(ev.parties.length === 2 && ev.parties.every(side => Array.isArray(side) && side.length && side.every(x => typeof x === 'string')))) say(ev.id, 'parties must be two lists of names');
}
for (const p of people) {
  common(p, { prefix: 'p-' });
  if (!regionIds.has(p.region)) say(p.id, `unknown region "${p.region}"`);
  if (!p.role) say(p.id, 'missing role');
  checkSections(p, 'person');
  if (p.span && p.span !== 'reign') say(p.id, 'span must be "reign" or left out');
}
for (const l of links) {
  common(l, { prefix: 'ln-' });
  if (!linkTypes.has(l.type)) say(l.id, `unknown type "${l.type}"`);
  if (!Array.isArray(l.eras) || l.eras.length < 2) say(l.id, 'needs at least two eras');
  for (const id of l.eras || []) {
    const e = eraById[id];
    if (!e) say(l.id, `unknown era "${id}"`);
    else if (e.end <= l.start || e.start >= l.end) say(l.id, `era "${id}" does not overlap the link`);
  }
}
for (const sl of slices) {
  const id = sl.id || '(slice)';
  if (!/^sl-[a-z0-9-]+$/.test(sl.id || '')) say(id, 'id must start with "sl-"');
  if (seen.has(sl.id)) say(id, 'duplicate id');
  seen.add(sl.id);
  if (!sl.name || !sl.population) say(id, 'needs a name and a population');
  if (!Number.isInteger(sl.start) || sl.start === 0 || sl.start < -70000 || sl.start > 2026) say(id, 'start must be a whole year between -70000 and 2026, not 0');
  for (const [r, text] of Object.entries(sl.regions || {})) {
    if (!regionIds.has(r)) say(id, `unknown region "${r}"`);
    if (/—/.test(text)) say(id, `em dash in ${r}`);
  }
  if (!(sl.sources || []).length) say(id, 'needs sources');
  for (const x of sl.sources || []) if (!sourceIds.has(x)) say(id, `unknown source "${x}"`);
}
for (const s of sources) {
  if (!s.id || !s.author || !s.title || !s.year) say(s.id || '(source)', 'source needs id, author, title, and year');
}

if (problems.length) {
  console.error(`Atlas data: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Atlas data OK: ${regions.length} regions, ${eras.length} eras, ${events.length} events, ${people.length} people, ${links.length} links, ${slices.length} time slices, ${sources.length} sources.`);
