import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { createIconsRouter } from '../icons.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { IconCatalog } from '../../services/iconSets.js';
import type { IconLookup } from '../../services/iconSearch.js';

const body = '<path fill="currentColor" d="M0 0h24v24H0z"/>';
const catalog = new IconCatalog([{
  prefix: 'cbi', version: '0', license: 'test', width: 24, height: 24,
  icons: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`doorbell-${i}`, { body }])),
  aliases: { bell: 'doorbell-0' },
}]);
// A catalog whose data would have escaped the filter: the route checks again.
const tampered: IconLookup = {
  entries: catalog.entries,
  get: (set, name) => ({ set, name, body: '<path d="M0 0" onload="alert(1)"/>', width: 24, height: 24 }),
};

async function serve(t: { after: (fn: () => void) => void }, lookup: IconLookup) {
  const app = express();
  app.use('/api/icons', createIconsRouter(async () => lookup));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return (path: string) => fetch(`http://127.0.0.1:${address.port}/api/icons${path}`);
}

test('search validates its parameters and caps the results', async t => {
  const get = await serve(t, catalog);
  const found = await get('/search?q=Doorbell&limit=500');
  assert.equal(found.status, 200);
  const { result } = await found.json();
  assert.equal(result.length, 60);
  assert.deepEqual(result[0], { set: 'cbi', name: 'doorbell-0', body, width: 24, height: 24 });
  assert.equal((await (await get('/search?q=sonnette')).json()).result.length, 30);
  assert.equal((await (await get('/search?q=sonnette&limit=2')).json()).result.length, 2);
  for (const query of ['', '?q=', '?q=%20', '?q=a&q=b', `?q=${'a'.repeat(65)}`, '?q=a&limit=x', '?q=a&limit=-1']) {
    assert.equal((await get('/search' + query)).status, 400, query);
  }
});

test('one icon by set and name, with strict validation', async t => {
  const get = await serve(t, catalog);
  const icon = await get('/cbi/doorbell-3');
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get('cache-control') ?? '', /max-age=\d+/);
  assert.equal((await icon.json()).result.name, 'doorbell-3');
  assert.equal((await (await get('/cbi/bell')).json()).result.name, 'doorbell-0');
  // Only the cbi set: Simple Icons and MDI names are refused.
  for (const path of ['/fa/home', '/mdi/doorbell-1', '/simple-icons/apple', '/CBI/doorbell-1', '/cbi/Doorbell-1',
    '/cbi/door_bell', '/cbi/..%2Fmdi', '/cbi/a%20b']) {
    assert.equal((await get(path)).status, 400, path);
  }
  for (const path of ['/cbi/constructor', '/cbi/missing']) assert.equal((await get(path)).status, 404, path);
});

test('never serves a body that fails the SVG filter', async t => {
  const get = await serve(t, tampered);
  assert.equal((await get('/cbi/doorbell-1')).status, 404);
  assert.deepEqual((await (await get('/search?q=doorbell')).json()).result, []);
});
