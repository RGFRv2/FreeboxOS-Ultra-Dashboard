import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIcon, peekRemoteIcon, rememberIcon, requestRemoteIcon, subscribeRemoteIcons } from '../remoteIcons.js';
import type { IconData, IconSet } from '../iconSvg.js';

const body = '<path fill="currentColor" d="M0 0h24v24H0z"/>';
const icon = (name: string, extra: Partial<IconData> = {}): IconData => ({ set: 'cbi', name, body, width: 24, height: 24, ...extra });
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('chosen icons are requested once, checked, and kept for the session', async t => {
  const calls: string[] = [];
  const fetchIcon = async (set: IconSet, name: string) => {
    calls.push(`${set}:${name}`);
    return name === 'missing' ? null : name === 'evil' ? icon(name, { body: '<script>alert(1)</script>' }) : icon(name);
  };
  let changes = 0;
  const unsubscribe = subscribeRemoteIcons(() => { changes++; });
  t.after(unsubscribe);

  assert.equal(peekRemoteIcon('cbi', 'doorbell'), undefined);
  requestRemoteIcon('cbi', 'doorbell', fetchIcon);
  requestRemoteIcon('cbi', 'doorbell', fetchIcon);
  assert.equal(peekRemoteIcon('cbi', 'doorbell')?.status, 'loading');
  await settle();
  const ready = peekRemoteIcon('cbi', 'doorbell');
  assert.ok(ready?.status === 'ready');
  assert.deepEqual(ready.icon.nodes, [{ tag: 'path', props: { fill: 'currentColor', d: 'M0 0h24v24H0z' } }]);
  requestRemoteIcon('cbi', 'doorbell', fetchIcon);
  assert.deepEqual(calls, ['cbi:doorbell']);
  assert.ok(changes >= 2);

  // Missing or unsafe icons end in error and are not asked again right away.
  for (const name of ['missing', 'evil']) {
    requestRemoteIcon('cbi', name, fetchIcon);
    await settle();
    assert.equal(peekRemoteIcon('cbi', name)?.status, 'error');
    requestRemoteIcon('cbi', name, fetchIcon);
  }
  assert.deepEqual(calls, ['cbi:doorbell', 'cbi:missing', 'cbi:evil']);

  // Search results are reused: choosing one needs no request.
  const result = loadIcon(icon('lightbulb'));
  assert.ok(result);
  rememberIcon(result);
  requestRemoteIcon('cbi', 'lightbulb', fetchIcon);
  assert.equal(peekRemoteIcon('cbi', 'lightbulb')?.status, 'ready');
  assert.equal(calls.length, 3);
  assert.equal(loadIcon(icon('bad', { body: '<path d="M0 0" onclick="x"/>' })), null);
});
