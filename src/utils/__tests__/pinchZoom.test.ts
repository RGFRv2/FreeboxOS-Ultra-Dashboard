import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinchZoom } from '../pinchZoom.js';

const start = [{ x: 50, y: 100 }, { x: 150, y: 100 }];
test('pinching preserves the network point between the fingers while moving', () => {
  const result = pinchZoom(start, [{ x: 20, y: 130 }, { x: 220, y: 130 }], { x: 10, y: 20 }, 1, 0.25, 3);
  assert.deepEqual(result, { zoom: 2, pan: { x: -60, y: -30 } });
});

test('pinch clamps extreme zoom and supports a two-finger pan', () => {
  const pan = { x: 0, y: 0 };
  assert.equal(pinchZoom(start, [start[0], start[0]], pan, 1, 0.25, 3).zoom, 0.25);
  assert.equal(pinchZoom([start[0], start[0]], start, pan, 1, 0.25, 3).zoom, 3);
  assert.deepEqual(pinchZoom(start, start.map(p => ({ ...p, x: p.x + 15 })), pan, 1, 0.25, 3).pan, { x: 15, y: 0 });
});
