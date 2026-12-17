import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOGO_BACKGROUNDS, MIN_LOGO_CONTRAST, contrastRatio, mixWithWhite, readableLogoColor } from '../brandColor.js';

const minContrast = (color: string) => Math.min(...LOGO_BACKGROUNDS.map(bg => contrastRatio(color, bg)));

test('contrast ratios follow the WCAG formula', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#FFFFFF', '#000000'), 21);
  assert.equal(contrastRatio('#252525', '#252525'), 1);
  assert.equal(contrastRatio('#767676', '#ffffff').toFixed(2), '4.54');
  assert.throws(() => contrastRatio('red', '#000000'));
});

test('mixing toward white goes from the color to white', () => {
  assert.equal(mixWithWhite('#000000', 0), '#000000');
  assert.equal(mixWithWhite('#000000', 1), '#FFFFFF');
  assert.equal(mixWithWhite('#ff0000', 0.5), '#FF8080');
  assert.equal(mixWithWhite('#123456', 2), '#FFFFFF');
});

test('a brand color that already stands out on every card background is kept', () => {
  for (const color of ['#76B900', '#FFFFFF', '#18BCF2', '#FF6900']) {
    assert.ok(minContrast(color) >= MIN_LOGO_CONTRAST, color);
    assert.equal(readableLogoColor(color), color);
  }
});

test('a dark brand color is lightened just enough to reach 3:1 on every background', () => {
  for (const color of ['#000000', '#1428A0', '#0C2E82', '#A50034', '#2C262D']) {
    const readable = readableLogoColor(color);
    assert.notEqual(readable, color);
    assert.ok(minContrast(readable) >= MIN_LOGO_CONTRAST, `${color} -> ${readable}`);
    // One step less of white would not be enough.
    const step = [...Array(101).keys()].find(i => mixWithWhite(color, i / 100) === readable)!;
    assert.ok(minContrast(mixWithWhite(color, (step - 1) / 100)) < MIN_LOGO_CONTRAST, color);
  }
});

test('the reference backgrounds are the dark card colors', () => {
  for (const background of LOGO_BACKGROUNDS) assert.ok(contrastRatio(background, '#000000') < 1.5, background);
});
