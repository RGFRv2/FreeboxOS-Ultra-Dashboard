import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wifiSignal } from '../wifiSignal.js';

test('Wi-Fi labels include the boundary readings and keep the exact signal on hover', () => {
  assert.equal(wifiSignal(-60)?.label, 'Fort');
  assert.equal(wifiSignal(-61)?.label, 'Moyen');
  assert.equal(wifiSignal(-70)?.label, 'Moyen');
  assert.equal(wifiSignal(-71)?.label, 'Faible');
  assert.match(wifiSignal(-71)!.title, /-71 dBm/);
});

test('missing or invalid readings have no label', () => {
  for (const value of [undefined, NaN, 0, 1, -128]) assert.equal(wifiSignal(value), null);
});
