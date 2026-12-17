import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containRect, isSvgFile } from '../svgToPng.js';
import { isLocalLogo } from '../deviceLogo.js';

test('SVG files are recognized by type, or by name without a type', () => {
  assert.ok(isSvgFile({ type: 'image/svg+xml', name: 'logo' }));
  assert.ok(isSvgFile({ type: '', name: 'Logo.SVG' }));
  assert.equal(isSvgFile({ type: 'image/png', name: 'logo.svg' }), false);
  assert.equal(isSvgFile({ type: 'text/html', name: 'logo.svg' }), false);
  // Only the PNG made from it is kept: an SVG data URL is never a local logo.
  assert.equal(isLocalLogo('data:image/svg+xml;base64,PHN2Zy8+'), false);
  assert.ok(isLocalLogo('data:image/png;base64,AAAA'));
});

test('the drawing keeps its proportions, centered in the square', () => {
  assert.deepEqual(containRect(100, 50, 256), { x: 0, y: 64, width: 256, height: 128 });
  assert.deepEqual(containRect(24, 48, 256), { x: 64, y: 0, width: 128, height: 256 });
  assert.deepEqual(containRect(512, 512, 256), { x: 0, y: 0, width: 256, height: 256 });
  // No intrinsic size (SVG without width/height in some browsers): the whole square.
  assert.deepEqual(containRect(0, 0, 256), { x: 0, y: 0, width: 256, height: 256 });
  assert.deepEqual(containRect(NaN, 10, 256), { x: 0, y: 0, width: 256, height: 256 });
});
