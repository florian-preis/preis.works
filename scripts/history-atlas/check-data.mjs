// Checks the world history atlas data: node scripts/history-atlas/check-data.mjs (or npm run history-atlas:check).
// Stops with a list of problems if anything is off.
import { readFileSync } from 'node:fs';

const dir = new URL('../../public/projects/history-atlas/app/data/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));

const regions = read('regions');
const eras = read('eras');
const sources = read('sources');
const problems = [];
const say = (id, msg) => problems.push(`${id}: ${msg}`);

const regionIds = new Set(regions.map(r => r.id));
const sourceIds = new Set(sources.map(s => s.id));
const kinds = new Set(['forager', 'culture', 'state', 'colonial', 'modern']);
const sectionKeys = new Set(['significance', 'power', 'economy', 'society', 'belief', 'knowhow', 'contacts', 'ending']);
const seen = new Set();

for (const e of eras) {
  const id = e.id || '(no id)';
  if (!/^[a-z0-9-]+$/.test(e.id || '')) say(id, 'id must use lowercase letters, digits, and hyphens');
  if (seen.has(e.id)) say(id, 'duplicate id');
  seen.add(e.id);
  if (!regionIds.has(e.region)) say(id, `unknown region "${e.region}"`);
  if (!e.name) say(id, 'missing name');
  if (!Number.isInteger(e.start) || !Number.isInteger(e.end)) say(id, 'start and end must be whole years');
  if (e.start === 0 || e.end === 0) say(id, 'there is no year 0');
  if (e.start >= e.end) say(id, 'start must be before end');
  if (e.start < -70000 || e.end > 2026) say(id, 'dates must fall between -70000 and 2026');
  if (!kinds.has(e.kind)) say(id, `unknown kind "${e.kind}"`);
  for (const k of Object.keys(e.sections || {})) if (!sectionKeys.has(k)) say(id, `unknown section "${k}"`);
  const hasText = e.summary || e.sections || e.misconception;
  if (hasText && !(e.sources || []).length) say(id, 'has text but no sources');
  for (const s of e.sources || []) if (!sourceIds.has(s)) say(id, `unknown source "${s}"`);
  const text = [e.summary, e.misconception, e.debate, ...Object.values(e.sections || {})].join(' ');
  if (/—/.test(text)) say(id, 'contains an em dash');
}
for (const s of sources) {
  if (!s.id || !s.author || !s.title || !s.year) say(s.id || '(source)', 'source needs id, author, title, and year');
}

if (problems.length) {
  console.error(`Atlas data: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Atlas data OK: ${regions.length} regions, ${eras.length} eras, ${sources.length} sources.`);
