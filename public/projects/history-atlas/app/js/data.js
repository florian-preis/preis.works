// Loads the atlas data. Each file is a JSON array with one record per line;
// the format is documented in data/README.md.

const url = name => new URL(`../data/${name}.json`, import.meta.url);

async function get(name) {
  const res = await fetch(url(name));
  if (!res.ok) throw new Error(`${name}.json: ${res.status}`);
  return res.json();
}

export async function loadData() {
  const [regions, eras, sources] = await Promise.all([get('regions'), get('eras'), get('sources')]);
  return {
    regions,
    eras,
    regionName: Object.fromEntries(regions.map(r => [r.id, r.name])),
    source: Object.fromEntries(sources.map(s => [s.id, s])),
  };
}
