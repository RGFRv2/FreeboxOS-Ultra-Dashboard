import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRates, formatRate, maxRate, missingRateReason } from '../deviceRates.js';
import type { LanPort } from '../../types/index.js';

const port = (id: number, device_count: number): LanPort =>
  ({ id, name: `Ethernet ${id}`, device_count, rate_down: 1_000, rate_up: 1_000 });

test('an unknown rate is not shown as an idle one', () => {
  assert.equal(formatRate(null), '—');
  assert.equal(formatRate(0), '0 b/s');
  assert.equal(formatRate(125_000), '1 Mb/s');
});

test('combined rates ignore the unknown ones and stay unknown when all are', () => {
  assert.equal(addRates(null, null), null);
  assert.equal(addRates(null, 0), 0);
  assert.equal(addRates(30, null), 30);
  assert.equal(addRates(30, 12), 42);
  assert.equal(maxRate(null, null), null);
  assert.equal(maxRate(0, null), 0);
  assert.equal(maxRate(null, 7), 7);
  assert.equal(maxRate(3, 7), 7);
});

test('a missing rate is explained by the port shared with other devices, when there is one', () => {
  const ports = [port(1, 1), port(3, 12)];
  const unknown = { rateDown: null, rateUp: null };
  assert.equal(missingRateReason({ rateDown: 0, rateUp: 0, switchPort: 3 }, ports), null);
  assert.equal(missingRateReason({ ...unknown, switchPort: 3 }, ports), 'Port Ethernet 3 partagé par 12 appareils');
  // Alone on its port, on a port that is no longer listed, or on none: sharing is not the reason
  for (const switchPort of [1, 2, undefined]) {
    assert.equal(missingRateReason({ ...unknown, switchPort }, ports), 'Débit non fourni par la Freebox');
  }
  assert.equal(missingRateReason({ rateDown: 5, rateUp: null }, ports), 'Débit non fourni par la Freebox');
});
