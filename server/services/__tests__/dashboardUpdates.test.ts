import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSemver, createUpdateCheck, latestTagVersion, parseSemver } from '../dashboardUpdates.js';

const tags = (...names: unknown[]) => names.map(name => ({ name }));

test('parses strict X.Y.Z versions only', () => {
  assert.deepEqual(parseSemver('1.10.0'), [1, 10, 0]);
  for (const invalid of ['v1.1.0', '1.1', '1.1.0-beta', '1.1.0+build', '01.1.0', ' 1.1.0', '1.1.0.1', 110, null]) {
    assert.equal(parseSemver(invalid), null, String(invalid));
  }
  assert.ok(compareSemver([1, 10, 0], [1, 9, 9]) > 0);
  assert.ok(compareSemver([1, 1, 0], [2, 0, 0]) < 0);
  assert.equal(compareSemver([1, 1, 0], [1, 1, 0]), 0);
});

test('picks the highest vX.Y.Z tag and ignores pre-releases and other tags', () => {
  assert.equal(latestTagVersion(tags('v1.9.0', 'v1.10.0', 'v1.2.3')), '1.10.0');
  assert.equal(latestTagVersion(tags('v1', '1.0.5-beta', 'v2.0.0-rc.1', 'v1.1.0', '2.0.0', 'latest', 42)), '1.1.0');
  assert.equal(latestTagVersion(tags('v1', 'nightly')), null);
  assert.equal(latestTagVersion({ message: 'Not Found' }), null);
  assert.equal(latestTagVersion([null, 'v3.0.0']), null);
});

test('reports only a newer published version', async () => {
  const check = (installed: string) => createUpdateCheck('owner/dashboard', installed, async () => tags('v1.1.0', 'v1.2.0'))();
  assert.deepEqual(await check('1.1.0'), { repository: 'owner/dashboard', version: '1.2.0', installed: '1.1.0' });
  assert.equal(await check('1.2.0'), null);
  assert.equal(await check('1.3.0'), null);
});

test('caches GitHub for six hours and shares concurrent lookups', async () => {
  let calls = 0;
  let clock = 0;
  let published = ['v1.2.0'];
  const check = createUpdateCheck('owner/dashboard', '1.1.0', async () => { calls++; return tags(...published); }, () => clock);
  const results = await Promise.all([check(), check(), check()]);
  assert.equal(calls, 1);
  assert.deepEqual(results.map(r => r?.version), ['1.2.0', '1.2.0', '1.2.0']);

  published = ['v1.3.0'];
  clock = 6 * 60 * 60_000 - 1;
  assert.equal((await check())?.version, '1.2.0');
  assert.equal(calls, 1);
  clock += 1;
  assert.equal((await check())?.version, '1.3.0');
  assert.equal(calls, 2);
});

test('an outage keeps the last known version and never throws', async () => {
  let clock = 0;
  let online = true;
  const check = createUpdateCheck('owner/dashboard', '1.1.0', async () => {
    if (!online) throw new Error('offline');
    return tags('v1.2.0');
  }, () => clock);
  assert.equal((await check())?.version, '1.2.0');
  online = false;
  clock = 7 * 60 * 60_000;
  assert.equal((await check())?.version, '1.2.0');

  const offline = createUpdateCheck('owner/dashboard', '1.1.0', async () => { throw new Error('offline'); });
  assert.equal(await offline(), null);
});

test('local builds and invalid settings never call GitHub', async () => {
  let calls = 0;
  const lookup = async () => { calls++; return tags('v9.0.0'); };
  for (const [repository, installed] of [['', '1.1.0'], ['not a repo', '1.1.0'], ['a/b/c', '1.1.0'], ['owner/dashboard', ''], ['owner/dashboard', 'dev']]) {
    assert.equal(await createUpdateCheck(repository, installed, lookup)(), null);
  }
  assert.equal(calls, 0);
});
