import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cbiIcons } from '../../generated/cbiIcons.js';
import { LOGO_BACKGROUNDS, contrastRatio } from '../brandColor.js';
import { BRANDS, autoIconNames, brandOf, brandOfIcon } from '../brandIcons.js';
import { THEME_ICON_COLOR, deviceLogoView, iconColor, readableBrandColor } from '../brandLogo.js';
import type { Device } from '../../types/index.js';

const device = (vendor: string, name = 'Appareil test', extra: Partial<Device> = {}): Device => ({
  id: 'ether-00:00:5e:00:53:03', name, type: 'phone', connection: 'wifi',
  speedDown: 0, speedUp: 0, active: true, mac: '00:00:5E:00:53:03', ip: '192.0.2.11',
  vendor, logoHints: { vendor, names: [name] }, ...extra,
});
const KEY = 'pk_example-123';
const iconOf = (view: ReturnType<typeof deviceLogoView>) => view.kind === 'icon' ? view.name : view.kind;

test('automatic mode: cbi product, then cbi brand logo, with or without a logo.dev key', () => {
  for (const token of ['', KEY]) {
    assert.equal(iconOf(deviceLogoView(token, device('Apple, Inc.', 'HomePod-Test'), 'auto')), 'homepod');
    assert.equal(iconOf(deviceLogoView(token, device('Apple, Inc.', 'MacBook-Test'), 'auto')), 'apple');
    assert.equal(iconOf(deviceLogoView(token, device('Samsung Electronics Co.,Ltd'), 'auto')), 'samsung');
  }
  const hue = deviceLogoView('', device('', 'Pont', { logoHints: { upnpManufacturer: 'Signify', mdnsServices: ['hue'] } }), 'auto');
  assert.equal(iconOf(hue), 'bridges-v2');
});

test('without a cbi icon, automatic mode uses logo.dev only with a valid key', () => {
  const box = device('Freebox SAS');
  assert.deepEqual(deviceLogoView('', box, 'auto'), { kind: 'generic' });
  assert.deepEqual(deviceLogoView(KEY, box, 'auto'),
    { kind: 'image', src: 'https://img.logo.dev/free.fr?token=pk_example-123&format=png' });
  assert.deepEqual(deviceLogoView(KEY, device('Unknown maker'), 'auto'), { kind: 'generic' });
  assert.deepEqual(deviceLogoView(KEY, device('Apple, Inc.', 'iPhone', { isRepeater: true }), 'auto'), { kind: 'generic' });
  assert.deepEqual(deviceLogoView(KEY, undefined, 'auto'), { kind: 'generic' });
});

test('no automatic Xbox, Nintendo or Fire TV logo', () => {
  assert.equal(iconOf(deviceLogoView('', device('Microsoft Corporation', 'XboxOne'), 'auto')), 'generic');
  assert.equal(iconOf(deviceLogoView('', device('Nintendo Co.,Ltd', 'Switch-Salon'), 'auto')), 'generic');
  // Fire TV: the Amazon logo, never the Fire TV product icon.
  assert.equal(iconOf(deviceLogoView('', device('Amazon Technologies Inc.', 'Fire-TV-Salon'), 'auto')), 'amazon-logo');
  for (const name of ['xbox', 'nintendo-switch-logo', 'nintendo', 'firetv', 'fire-tv']) assert.ok(!autoIconNames.includes(name), name);
});

test('explicit choices keep their meaning', () => {
  const phone = device('Apple, Inc.', 'HomePod-Test');
  const image = 'data:image/png;base64,AAAA';
  assert.deepEqual(deviceLogoView(KEY, phone, image), { kind: 'image', src: image });
  assert.deepEqual(deviceLogoView(KEY, phone, 'generic'), { kind: 'generic' });
  // A domain chosen by hand is a logo.dev choice: no key, no image.
  assert.deepEqual(deviceLogoView('', phone, 'sony.com'), { kind: 'generic' });
  assert.equal(deviceLogoView(KEY, phone, 'sony.com').kind, 'image');
});

test('every automatic icon is bundled and drawn readably, in its brand color or gray', () => {
  assert.deepEqual(Object.keys(cbiIcons).sort(), autoIconNames);
  for (const [domain, brand] of Object.entries(BRANDS)) {
    if (brand.hex) assert.match(brand.hex, /^#[0-9A-F]{6}$/, domain);
    const color = readableBrandColor(brand.hex);
    for (const background of LOGO_BACKGROUNDS) assert.ok(contrastRatio(color, background) >= 3, `${domain} on ${background}`);
  }
  for (const [name, icon] of Object.entries(cbiIcons)) {
    assert.ok(icon.paths.length > 0 && icon.paths.every(d => /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,\s+-]+$/.test(d)), name);
  }
  assert.ok(!JSON.stringify(cbiIcons).includes('http'));
  const samsung = deviceLogoView('', device('Samsung Electronics Co.,Ltd'), 'auto');
  assert.ok(samsung.kind === 'icon' && samsung.color !== BRANDS['samsung.com'].hex && samsung.color === readableBrandColor('#1428A0'));
  const sonoff = deviceLogoView('', device('Espressif Inc.', 'Prise', { logoHints: { vendor: 'Espressif Inc.', mdnsServices: ['ewelink'] } }), 'auto');
  assert.ok(sonoff.kind === 'icon' && sonoff.name === 'sonoff-logo' && sonoff.color === THEME_ICON_COLOR);
  assert.equal(brandOf('constructor'), undefined);
  assert.equal(brandOfIcon('homepod')?.title, 'Apple');
  assert.equal(brandOfIcon('constructor'), undefined);
});

test('icons chosen in the search: bundled when possible, in the chosen color', () => {
  const phone = device('Apple, Inc.');
  const homepod = deviceLogoView('', phone, 'icon:cbi:homepod');
  assert.ok(homepod.kind === 'icon' && homepod.name === 'homepod');
  assert.equal(homepod.color, readableBrandColor(BRANDS['apple.com'].hex));
  for (const background of LOGO_BACKGROUNDS) assert.ok(contrastRatio(homepod.color, background) >= 3);
  const themed = deviceLogoView('', phone, 'icon:cbi:homepod:theme');
  assert.equal(themed.kind === 'icon' && themed.color, THEME_ICON_COLOR);
  // A custom color is drawn as chosen, even with a low contrast.
  const custom = deviceLogoView('', phone, 'icon:cbi:samsung:#101010');
  assert.equal(custom.kind === 'icon' && custom.color, '#101010');
  // Not bundled: fetched by name, gray without a known brand.
  assert.deepEqual(deviceLogoView(KEY, phone, 'icon:cbi:xbox'), { kind: 'remote', set: 'cbi', name: 'xbox', color: THEME_ICON_COLOR });
  assert.deepEqual(deviceLogoView(KEY, phone, 'icon:cbi:ring-doorbell-pro:#a1b2c3'),
    { kind: 'remote', set: 'cbi', name: 'ring-doorbell-pro', color: '#a1b2c3' });
  assert.equal(iconColor('brand', 'constructor'), THEME_ICON_COLOR);
  assert.equal(iconColor('brand', 'tplink-router'), readableBrandColor('#4ACBD6'));
  // Never "icon:<slug>" nor other sets: those are plain logo.dev-less choices, so generic.
  for (const choice of ['icon:apple', 'icon:simple-icons:apple', 'icon:mdi:doorbell']) {
    assert.deepEqual(deviceLogoView('', phone, choice), { kind: 'generic' });
  }
});
