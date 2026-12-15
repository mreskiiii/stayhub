import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const country = '[out:json][timeout:120];area["ISO3166-1"="ID"][admin_level=2]->.country;';
const queries = {
  indonesia: 'nwr["tourism"="hotel"]["name"](area.country);out center tags;',
  cities: 'node["place"~"^(city|town)$"]["name"](area.country);out body;',
};
async function source(key) {
  let data;
  if (process.argv.includes('--from-local')) {
    data = JSON.parse(await readFile('.local/' + key + '.json', 'utf8'));
  } else {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'User-Agent': 'StayHub-Indonesian-Hotel-Directory/1.0' },
      body: new URLSearchParams({ data: country + queries[key] }),
      signal: AbortSignal.timeout(165000),
    });
    if (!response.ok) throw Error('Overpass returned ' + response.status);
    data = await response.json();
  }
  if (data.remark || !data.elements?.length || !data.osm3s?.timestamp_osm_base)
    throw Error('Incomplete Overpass response: ' + (data.remark || key));
  return data;
}
const hotels = await source('indonesia');
const { elements: cities } = await source('cities');
function near(lat, lon) {
  let nearest,
    distance = 50;
  const scale = Math.cos((lat * Math.PI) / 180);
  for (const city of cities) {
    if (Math.abs(city.lat - lat) > 0.46 || Math.abs(city.lon - lon) > 0.47) continue;
    const km = 111.2 * Math.hypot(lat - city.lat, (lon - city.lon) * scale);
    if (km < distance) {
      nearest = city.tags.name;
      distance = km;
    }
  }
  return nearest;
}
const entries = [];
for (const row of hotels.elements) {
  const { lat, lon } = row.center || row;
  if (!Number.isFinite(lat) || !Number.isFinite(lon))
    throw Error('Missing coordinates for ' + row.id);
  const t = row.tags;
  const city = t['addr:city'] || t['addr:town'];
  const address = [t['addr:street'], t['addr:housenumber'], t['addr:suburb'], city, t['addr:state']]
    .filter(Boolean)
    .join(', ');
  entries.push({
    id: row.type + '/' + row.id,
    name: t.name.trim(),
    lat,
    lon,
    address,
    nearby: city ? undefined : near(lat, lon),
  });
}
entries.sort(
  (a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }) || a.id.localeCompare(b.id),
);
const directory = fileURLToPath(new URL('../api/data/', import.meta.url));
await mkdir(directory, { recursive: true });
const output = path.join(directory, 'indonesia.json.gz');
const temp = output + '.' + randomUUID() + '.tmp';
const data = {
  updated: hotels.osm3s.timestamp_osm_base,
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  entries,
};
await writeFile(temp, gzipSync(JSON.stringify(data), { level: 9 }));
await rename(temp, output);
console.log(
  'Saved ' +
    entries.length +
    ' hotel entries, ' +
    entries.filter((x) => x.nearby).length +
    ' with a nearby place. Restart the API to reload.',
);
