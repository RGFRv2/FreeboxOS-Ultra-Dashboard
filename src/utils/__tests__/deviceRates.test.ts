import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRates, formatRate, maxRate } from '../deviceRates.js';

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
