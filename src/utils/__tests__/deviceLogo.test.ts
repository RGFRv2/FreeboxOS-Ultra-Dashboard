import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deviceLogoSource, formatIconChoice, isLocalLogo, isSharedLogo, logoKey, normalizeDomain, normalizeHexColor, parseIconChoice,
} from '../deviceLogo.js';
import { publicLogoToken } from '../logoDev.js';
import type { Device } from '../../types/index.js';

const phone: Device = {
  id: 'ether-00:00:5e:00:53:02', name: 'Téléphone test', type: 'phone', connection: 'wifi',
  speedDown: 0, speedUp: 0, active: true, mac: '00:00:5E:00:53:02', ip: '192.0.2.10',
  vendor: 'Apple, Inc.', logoHints: { vendor: 'Apple, Inc.', names: ['Téléphone test'] },
};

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

test('without a valid public key no logo.dev URL is built, whatever the choice', () => {
  const image = 'data:image/png;base64,AAAA';
  for (const value of [undefined, '', '   ', 'pk_', 'pk_LOGO_DEV_PUBLIC_KEY', 'sk_example', 'pk_"><script>']) {
    const token = publicLogoToken(value);
    for (const choice of ['auto', 'apple.com', 'generic']) {
      assert.equal(deviceLogoSource(token, phone, choice), '', `${String(value)} / ${choice}`);
    }
    assert.equal(deviceLogoSource(token, undefined, 'auto'), '');
    // A local image stays in the browser and needs no key.
    assert.equal(deviceLogoSource(token, phone, image), image);
  }
});

test('with a public key logo.dev only receives a brand domain', () => {
  const url = deviceLogoSource(publicLogoToken('pk_example-123'), phone, 'auto');
  assert.equal(url, 'https://img.logo.dev/apple.com?token=pk_example-123&format=png&theme=dark');
  for (const leak of ['Téléphone', 'test', '00:00:5E', '192.0.2.10']) assert.ok(!url.includes(leak), leak);
  assert.equal(deviceLogoSource('pk_example-123', phone, 'generic'), '');
  assert.equal(deviceLogoSource('pk_example-123', { ...phone, isRepeater: true }, 'auto'), '');
});

describe('icon choices', () => {
  it('parses the stored forms', () => {
    assert.deepEqual(parseIconChoice('icon:cbi:aqara-g4'), { set: 'cbi', name: 'aqara-g4', color: 'brand' });
    assert.deepEqual(parseIconChoice('icon:cbi:doorbell:theme'), { set: 'cbi', name: 'doorbell', color: 'theme' });
    assert.deepEqual(parseIconChoice('icon:cbi:apple:#a1b2c3'), { set: 'cbi', name: 'apple', color: '#a1b2c3' });
    assert.equal(deviceLogoSource('pk_example-123', phone, 'icon:cbi:apple'), '');
  });

  it('rejects anything else, other sets and the never published "icon:<slug>" included', () => {
    for (const value of [
      'icon:', 'icon:apple', 'icon:Apple', 'icon:fa:home', 'icon:mdi:home', 'icon:simple-icons:apple', 'icon:cbi:',
      'icon:cbi:Home', 'icon:cbi:home:#A1B2C3', 'icon:cbi:home:#abc', 'icon:cbi:home:brand', 'icon:cbi:home:red',
      'icon:cbi:home:#a1b2c3:x', 'icon:cbi:../home', 'icon:cbi:home ', 'icon:cbi:apple:#a1b2c3;', 'icon:cbi:door--bell',
      'icon:constructor:x', 'icon:cbi:' + 'a'.repeat(65), 'cbi:home', 42,
    ]) {
      assert.equal(parseIconChoice(value), null, String(value));
      assert.equal(isSharedLogo(value), false, String(value));
    }
  });

  it('formats choices canonically', () => {
    assert.equal(formatIconChoice({ set: 'cbi', name: 'aqara-g4', color: 'brand' }), 'icon:cbi:aqara-g4');
    assert.equal(formatIconChoice({ set: 'cbi', name: 'aqara-g4', color: 'theme' }), 'icon:cbi:aqara-g4:theme');
    assert.equal(formatIconChoice({ set: 'cbi', name: 'apple', color: '#A1B2C3' }), 'icon:cbi:apple:#a1b2c3');
    assert.equal(formatIconChoice({ set: 'cbi', name: 'home', color: '#xyz' as `#${string}` }), '');
    assert.equal(formatIconChoice({ set: 'fa' as 'cbi', name: 'home', color: 'brand' }), '');
    for (const value of ['icon:cbi:aqara-g4', 'icon:cbi:doorbell:theme', 'icon:cbi:apple:#a1b2c3']) {
      assert.equal(formatIconChoice(parseIconChoice(value)!), value);
      assert.ok(isSharedLogo(value));
    }
    assert.equal(normalizeHexColor('#ABCDEF'), '#abcdef');
    assert.equal(normalizeHexColor('ABCDEF'), null);
  });
});
