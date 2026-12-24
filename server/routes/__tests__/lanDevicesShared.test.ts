import assert from 'node:assert/strict';
import { once } from 'node:events';
import { beforeEach, test, type TestContext } from 'node:test';
import express from 'express';
import lan from '../lan.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { freeboxApi } from '../../services/freeboxApi.js';
import { freeboxHttp } from '../../services/freeboxTls.js';

const host = (id: string, mac = 'AA:BB:CC:00:00:01') => ({ id, l2ident: { id: mac }, active: true, reachable: true });

// Answers per endpoint, for a box with one repeater, one switch port and one AP
const answers: Record<string, unknown> = {
  '/lan/browser/interfaces/': [{ name: 'pub' }],
  '/lan/browser/pub/': [host('device')],
  '/repeater/': [{ id: 1, connection: 'connected' }],
  '/repeater/1/host/': [],
  '/switch/status/': [{ id: 1, link: 'up', mac_list: [{ mac: 'AA:BB:CC:00:00:01' }] }],
  '/switch/port/1/stats/': { rx_bytes_rate: 1, tx_bytes_rate: 1 },
  '/wifi/ap/': [{ id: 0, config: { band: '5g' } }],
  '/wifi/ap/0/stations/': [],
  '/system/': { mac: '00:00:00:00:00:01' },
  '/lan/config/': { ip: '192.168.1.254' }
};

// Every test starts with a session of its own, so nothing is reused between them
let session = 0;
let token = '';
beforeEach(() => { token = `session-${++session}`; });

async function start(t: TestContext, otherAnswers: Record<string, unknown> = {}) {
  const replies = { ...answers, ...otherAnswers };
  const app = express();
  app.use('/api/lan', lan);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  const localFetch = globalThis.fetch;
  const calls: string[] = [];
  const box = { down: false };
  t.mock.method(freeboxApi, 'getSessionToken', () => token);
  t.mock.method(freeboxHttp, 'fetch', async (url: string) => {
    const path = new URL(url).pathname.replace(/^\/api\/v[0-9]+/, '').replace(/\/?$/, '/');
    calls.push(path);
    await new Promise(resolve => setTimeout(resolve, 5));
    if (box.down) return Response.json({ success: false, error_code: 'auth_required' });
    return path in replies
      ? Response.json({ success: true, result: replies[path] })
      : Response.json({ success: false, error_code: 'not_found' });
  });
  const devices = async () =>
    (await localFetch(`http://127.0.0.1:${address.port}/api/lan/devices`)).json();
  return { calls, box, devices };
}

const count = (calls: string[], path: string) => calls.filter(call => call === path).length;

test('tabs asking at the same time share one round of Freebox calls', async t => {
  const { calls, devices } = await start(t);
  const responses = await Promise.all([devices(), devices(), devices()]);
  for (const response of responses) {
    assert.equal(response.success, true);
    assert.equal(response.result[0].id, 'device');
    assert.ok(response.logos);
  }
  for (const path of ['/lan/browser/pub/', '/repeater/', '/repeater/1/host/', '/switch/status/',
    '/switch/port/1/stats/', '/wifi/ap/0/stations/']) {
    assert.equal(count(calls, path), 1, path);
  }
});

test('a tab asking just after another reuses its answer', async t => {
  const { calls, devices } = await start(t);
  const first = await devices();
  const before = calls.length;
  assert.deepEqual(await devices(), first);
  assert.equal(calls.length, before);
});

test('every port in use is measured, and only a device alone on its port has rates', async t => {
  const { calls, devices } = await start(t, {
    '/lan/browser/pub/': [
      host('nas', 'AA:BB:CC:00:00:01'), host('tv', 'AA:BB:CC:00:00:02'),
      host('pc', 'AA:BB:CC:00:00:03'), host('server', 'AA:BB:CC:00:00:04')
    ],
    '/repeater/': [],
    '/switch/status/': [
      // Some boxes give no stats for their SFP port: the call fails, the port stays listed
      { id: 9999, name: 'SFP Lan', link: 'up', speed: '10000', mac_list: [{ mac: 'AA:BB:CC:00:00:04' }] },
      { id: 3, name: 'Ethernet 3', link: 'up', speed: '2500', mac_list: [{ mac: 'AA:BB:CC:00:00:02' }, { mac: 'AA:BB:CC:00:00:03' }] },
      { id: 1, name: 'Ethernet 1', link: 'up', speed: '100', mac_list: [{ mac: 'AA:BB:CC:00:00:01' }] },
      { id: 2, name: 'Ethernet 2', link: 'down' }
    ],
    '/switch/port/1/stats/': { tx_bytes_rate: 700, rx_bytes_rate: 20 },
    '/switch/port/3/stats/': { tx_bytes_rate: 40_000, rx_bytes_rate: 500_000 }
  });
  const response = await devices();
  assert.deepEqual(response.ports, [
    { id: 1, name: 'Ethernet 1', speed: 100, device_count: 1, rate_down: 700, rate_up: 20 },
    { id: 3, name: 'Ethernet 3', speed: 2500, device_count: 2, rate_down: 40_000, rate_up: 500_000 },
    { id: 9999, name: 'SFP Lan', speed: 10_000, device_count: 1, rate_down: null, rate_up: null }
  ]);
  assert.deepEqual(
    response.result.map((d: Record<string, unknown>) => [d.id, d.switch_port, d.rate_down, d.rate_up]),
    [['nas', 1, 700, 20], ['tv', 3, null, null], ['pc', 3, null, null], ['server', 9999, null, null]]
  );
  assert.equal(count(calls, '/switch/port/2/stats/'), 0);
});

test('a failure is not reused', async t => {
  const { box, devices } = await start(t);
  box.down = true;
  assert.equal((await devices()).error_code, 'auth_required');
  box.down = false;
  assert.equal((await devices()).success, true);
});

test('the devices of a session are not served to the next one', async t => {
  const { calls, devices } = await start(t);
  await devices();
  token = 'after-logout';
  await devices();
  assert.equal(count(calls, '/lan/browser/pub/'), 2);
});
