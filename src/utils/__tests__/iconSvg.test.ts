import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isIconName, isIconSet, isSafeIconBody, parseIconBody } from '../iconSvg.js';

describe('parseIconBody', () => {
  it('keeps plain shapes as React props', () => {
    assert.deepEqual(parseIconBody('<path fill="currentColor" fill-rule="evenodd" d="M1 2h3v4z" clip-rule="evenodd"/>'), [
      { tag: 'path', props: { fill: 'currentColor', fillRule: 'evenodd', d: 'M1 2h3v4z', clipRule: 'evenodd' } },
    ]);
    assert.deepEqual(parseIconBody(' <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>\n<path d="M0 0"/> '), [
      { tag: 'circle', props: { cx: '12', cy: '12', r: '3.5', fill: 'none', stroke: 'currentColor', strokeWidth: '2' } },
      { tag: 'path', props: { d: 'M0 0' } },
    ]);
  });

  it('rejects scripts, events, links, styles and anything unexpected', () => {
    for (const body of [
      '<script>alert(1)</script>',
      '<path d="M0 0"/><script>alert(1)</script>',
      '<path d="M0 0" onload="alert(1)"/>',
      '<path d="M0 0" ONCLICK="alert(1)"/>',
      '<path d="M0 0"/ onmouseover="x">',
      '<foreignObject><div/></foreignObject>',
      '<a href="javascript:alert(1)"><path d="M0 0"/></a>',
      '<path d="javascript:alert(1)"/>',
      '<use href="#a"/>',
      '<image href="https://example.com/a.png"/>',
      '<path d="M0 0" style="fill:red"/>',
      '<path d="M0 0" fill="url(#gradient)"/>',
      '<path d="M0 0" fill="red"/>',
      '<path d="M0 0" class="x"/>',
      '<path d="M0 0" d="M1 1"/>',
      '<path d="M0 0"></path>',
      '<g><path d="M0 0"/></g>',
      '<path d="M0 0"/>text',
      '<!-- comment --><path d="M0 0"/>',
      '<path d="M0 0&#x3c;"/>',
      '<path d=\'M0 0\'/>',
      '<path d="M0 0" transform="translate(1) url(x)"/>',
      '', '   ', 42, null,
      '<path d="M0 0"/>'.repeat(5000),
    ]) {
      assert.equal(parseIconBody(body), null, String(body).slice(0, 60));
      assert.equal(isSafeIconBody(body), false);
    }
  });
});

describe('icon sets and names', () => {
  it('accepts only the three sets and plain names', () => {
    assert.ok(isIconSet('cbi'));
    for (const set of ['mdi', 'simple-icons', 'fa', 'CBI', '', 'cbi ', 'constructor', undefined]) assert.equal(isIconSet(set), false);
    for (const name of ['doorbell-video', 'aqara-g4', 'apple', '3d', 'a']) assert.ok(isIconName(name));
    for (const name of ['', 'Doorbell', 'door_bell', '-door', 'door-', 'door--bell', '../x', 'a/b', 'x'.repeat(65), 7]) {
      assert.equal(isIconName(name), false, String(name));
    }
  });
});
