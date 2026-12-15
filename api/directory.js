import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { orderRoutes } from './directory-orders.js';
import { source, demoAllowed } from './inventory.js';
const snapshot = readFileSync(new URL('./data/indonesia.json.gz', import.meta.url));
const data = JSON.parse(gunzipSync(snapshot).toString('utf8'));
const normalize = (value) =>
  value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('id').trim();
const records = data.entries.map((place) => ({
  place,
  index: normalize([place.name, place.address, place.nearby].join(' ')),
}));
const search = z.object({
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
const pageSize = 24;
export function directoryRoutes(router) {
  orderRoutes(router, new Map(data.entries.map((place) => [place.id, place])));
  router.get('/directory', (req, res) => {
    const { q, page } = search.parse(req.query);
    const words = normalize(q).split(/\s+/).filter(Boolean);
    const matches = words.length
      ? records.filter((row) => words.every((word) => row.index.includes(word)))
      : records;
    const start = (page - 1) * pageSize;
    res.json({
      updated: data.updated,
      source,
      demoAllowed,
      total: matches.length,
      pageSize,
      page,
      items: matches.slice(start, start + pageSize).map((r) => r.place),
    });
  });
  router.get('/directory/download', (req, res) =>
    res.type('application/gzip').attachment('stayhub-osm-indonesia.json.gz').send(snapshot),
  );
}
