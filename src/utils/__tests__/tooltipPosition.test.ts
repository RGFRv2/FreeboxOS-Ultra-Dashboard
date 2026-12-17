import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeTooltipCoords } from '../tooltipPosition.js';

describe('computeTooltipCoords', () => {
  it('centers above the trigger when space is available', () => {
    const coords = computeTooltipCoords(
      { top: 200, bottom: 220, left: 400, right: 500, width: 100, height: 20 },
      { width: 180, height: 32 },
      { width: 1280, height: 800 },
      'top'
    );

    assert.equal(coords.resolvedPosition, 'top');
    assert.equal(coords.top, 200 - 32 - 8);
    assert.equal(coords.left, 400 + (100 - 180) / 2);
  });

  it('clamps horizontally inside narrow mobile viewports so long names never overflow', () => {
    const leftEdge = computeTooltipCoords(
      { top: 240, bottom: 260, left: 10, right: 90, width: 80, height: 20 },
      { width: 260, height: 36 },
      { width: 360, height: 740 },
      'top'
    );
    assert.equal(leftEdge.left, 8);

    const rightEdge = computeTooltipCoords(
      { top: 240, bottom: 260, left: 260, right: 348, width: 88, height: 20 },
      { width: 260, height: 36 },
      { width: 360, height: 740 },
      'top'
    );
    assert.equal(rightEdge.left, 360 - 260 - 8);
  });

  it('auto-flips from top to bottom near the top edge when more space exists below', () => {
    const coords = computeTooltipCoords(
      { top: 18, bottom: 38, left: 100, right: 200, width: 100, height: 20 },
      { width: 160, height: 32 },
      { width: 390, height: 844 },
      'top'
    );

    assert.equal(coords.resolvedPosition, 'bottom');
    assert.equal(coords.top, 38 + 8);
  });

  it('positions bottom, left, and right placements within viewport margins', () => {
    const trigger = { top: 200, bottom: 224, left: 300, right: 380, width: 80, height: 24 };
    const box = { width: 120, height: 32 };
    const viewport = { width: 1000, height: 600 };

    const bottom = computeTooltipCoords(trigger, box, viewport, 'bottom');
    assert.equal(bottom.resolvedPosition, 'bottom');
    assert.equal(bottom.top, 224 + 8);
    assert.equal(bottom.left, 300 + (80 - 120) / 2);

    const left = computeTooltipCoords(trigger, box, viewport, 'left');
    assert.equal(left.resolvedPosition, 'left');
    assert.equal(left.top, 200 + (24 - 32) / 2);
    assert.equal(left.left, 300 - 120 - 8);

    const right = computeTooltipCoords(trigger, box, viewport, 'right');
    assert.equal(right.resolvedPosition, 'right');
    assert.equal(right.top, 200 + (24 - 32) / 2);
    assert.equal(right.left, 380 + 8);
  });
});
