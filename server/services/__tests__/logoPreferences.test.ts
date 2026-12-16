import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LogoStore } from '../logoPreferences.js';
import { resolveLogo } from '../../../src/utils/deviceLogo.js';

test('network defaults and individual overrides survive restart without storing images', t => {
  const dir = mkdtempSync(join(tmpdir(), 'dashboard-logos-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = 'freebox:logo:001122334455';
  const first = new LogoStore(dir);
  assert.equal(resolveLogo(first.preferences, key), 'auto');
  first.save('default', 'generic');
  first.save(key, 'auto');
  assert.equal(resolveLogo(first.preferences, key), 'auto');
  first.save(key, 'sony.com');
  const second = new LogoStore(dir);
  const local = 'data:image/png;base64,AAAA';
  assert.equal(resolveLogo(second.preferences, key, local), local);
  assert.equal(resolveLogo(second.preferences, key), 'sony.com');
  assert.equal(resolveLogo(second.preferences, 'freebox:logo:other'), 'generic');
  second.save('default', 'apple.com');
  assert.equal(resolveLogo(second.preferences, key), 'sony.com');
  second.save(key, 'inherit');
  assert.equal(resolveLogo(second.preferences, key), 'apple.com');
  for (const invalid of [local, 'data:image/svg+xml;base64,AAAA', 'https://test.com/key', 'file', '']) {
    assert.throws(() => second.save(key, invalid));
    assert.throws(() => second.save('default', invalid));
  }
  assert.throws(() => second.save('default', 'inherit'));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, '.device-logos.json'), 'utf8')), { default: 'apple.com' });
});
