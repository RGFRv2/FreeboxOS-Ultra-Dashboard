import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLocalLogo, logoKey, normalizeDomain } from '../deviceLogo.js';

test('a logo follows a MAC address and falls back to the device ID', () => {
  assert.equal(logoKey({ id: 'old', mac: 'aa:bb:cc:dd:ee:ff' }),
    logoKey({ id: 'new', mac: 'AA-BB-CC-DD-EE-FF' }));
  assert.notEqual(logoKey({ id: 'a' }), logoKey({ id: 'b' }));
});

test('brand overrides only accept domains without paths, credentials or parameters', () => {
  assert.equal(normalizeDomain(' HTTPS://Example.CO.UK/ '), 'example.co.uk');
  for (const invalid of ['auto', 'generic', 'example.com/a', 'test@example.com', 'a.fr?token=x', 'a.fr#x', '127.0.0.1']) {
    assert.equal(normalizeDomain(invalid), '');
  }
});

test('local logos are restricted to inline PNG, JPEG and WebP files', () => {
  for (const format of ['png', 'jpeg', 'webp']) assert.ok(isLocalLogo('data:image/' + format + ';base64,AAAA'));
  assert.equal(isLocalLogo('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isLocalLogo('https://example.com/image.jpg'), false);
});
