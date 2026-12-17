import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cbiIcons } from '../../generated/cbiIcons.js';
import { inferLogoDomain, type LogoHints } from '../logoInference.js';
import { PRODUCT_RULES, inferProductIcon, productIconNames } from '../productInference.js';

const product = (hints: LogoHints) => inferProductIcon(hints, inferLogoDomain(hints));

describe('inferProductIcon', () => {
  it('recognizes Apple products by name or Freebox host type', () => {
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['HomePod-Salon'] }), 'homepod');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['HomePod-mini-Cuisine'] }), 'homepod-mini');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['homepod mini'] }), 'homepod-mini');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['iPhone-de-Test'] }), 'apple-iphone');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['Telephone'], hostType: 'smartphone' }), 'apple-iphone');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['iPad-Test'] }), 'apple-ipad-pro');
    assert.equal(product({ vendor: 'Apple, Inc.', hostType: 'tablet' }), 'apple-ipad-pro');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['Apple-TV-Salon'] }), 'apple-tv-box');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['Watch'] }), 'apple-watch');
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['MacBook-Test'], hostType: 'laptop' }), null);
  });

  it('prefers the name typed by the user over announced names and the host type', () => {
    assert.equal(product({ vendor: 'Apple, Inc.', manualName: 'iPad cuisine', names: ['iPhone-Test'], hostType: 'smartphone' }), 'apple-ipad-pro');
  });

  it('recognizes other brands only with their own keywords', () => {
    assert.equal(product({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', names: ['P110'] }), 'tp-link-tapo');
    assert.equal(product({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', names: ['Tapo_Plug'] }), 'tp-link-tapo');
    assert.equal(product({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', names: ['deco-m5'] }), 'tplink-router');
    assert.equal(product({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', names: ['RE450'] }), 'tplink-re450');
    assert.equal(product({ vendor: 'Beijing Xiaomi Mobile Software Co., Ltd', names: ['zhimi-airpurifier-test'] }), 'xiaomi-air-purifier');
    assert.equal(product({ vendor: 'Beijing Xiaomi Mobile Software Co., Ltd', names: ['airp-chambre'] }), 'xiaomi-air-purifier');
    assert.equal(product({ vendor: 'Synology Incorporated', names: ['DS920+'] }), 'nas-v2');
    assert.equal(product({ vendor: 'QNAP Systems, Inc.', hostType: 'nas' }), 'nas-v2');
    assert.equal(product({ upnpManufacturer: 'Signify', mdnsServices: ['hue'] }), 'bridges-v2');
    assert.equal(product({ vendor: 'Espressif Inc.', mdnsServices: ['ewelink'] }), 'sonoff-logo');
    assert.equal(product({ vendor: 'Lumi United Technology Co., Ltd', names: ['Aqara-Hub-M3'] }), 'aqara-m3');
    assert.equal(product({ vendor: 'Lumi United Technology Co., Ltd', names: ['lumi-sensor'] }), 'aqara');
    assert.equal(product({ vendor: 'LG Electronics', hostType: 'television' }), 'lg-oled55');
    assert.equal(product({ vendor: 'Google, Inc.', names: ['Chromecast-Test'] }), 'chromecast');
    assert.equal(product({ vendor: 'Google, Inc.', names: ['Nest-Hub-Max'] }), 'nest-hub');
    assert.equal(product({ vendor: 'Amazon Technologies Inc.', names: ['echo-dot-cuisine'] }), 'echo-dot-gen-4');
    assert.equal(product({ vendor: 'Amazon Technologies Inc.', names: ['Echo-Salon'] }), 'echo-gen-2');
    assert.equal(product({ vendor: 'Sonos, Inc.', names: ['Sonos Beam'] }), 'sonos-beam');
    assert.equal(product({ vendor: 'Sony Interactive Entertainment Inc.', names: ['PS5-Salon'] }), 'playstation-5');
    assert.equal(product({ vendor: 'Sony Corporation', hostType: 'vg_console' }), 'playstation');
    assert.equal(product({ vendor: 'Raspberry Pi Trading Ltd' }), 'raspberry-pi');
  });

  it('avoids false positives', () => {
    // Keyword without the brand, brand without a keyword, keyword inside another word.
    assert.equal(product({ names: ['nas-maison'] }), null);
    assert.equal(product({ vendor: 'Samsung Electronics Co.,Ltd', hostType: 'television' }), null);
    assert.equal(product({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', names: ['decodeur-salon'] }), null);
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['watchdog'] }), null);
    assert.equal(product({ vendor: 'Sonos, Inc.', names: ['phone', 'Sonos-Submarine'] }), null);
    assert.equal(product({ vendor: 'Microsoft Corporation', names: ['Surface-Test'], hostType: 'laptop' }), null);
    assert.equal(product({ vendor: 'Google, Inc.', names: ['Pixelbook'] }), null);
    assert.equal(product({ vendor: 'Apple, Inc.', names: ['imprimante'] }), null);
    assert.equal(inferProductIcon({ names: ['HomePod'] }, null), null);
  });

  it('never picks Xbox, Nintendo or Fire TV icons automatically', () => {
    assert.equal(product({ vendor: 'Microsoft Corporation', names: ['XboxOne'], hostType: 'vg_console' }), null);
    assert.equal(product({ vendor: 'Nintendo Co.,Ltd', names: ['Switch-Salon'], hostType: 'vg_console' }), null);
    assert.equal(product({ vendor: 'Amazon Technologies Inc.', names: ['Fire-TV-Salon'] }), null);
    for (const icon of ['xbox', 'nintendo-switch-logo', 'firetv']) assert.ok(!productIconNames.includes(icon), icon);
  });

  it('only names icons that were extracted', () => {
    for (const name of productIconNames) assert.ok(cbiIcons[name], name);
    for (const rule of PRODUCT_RULES) {
      assert.ok(rule.always || rule.name || rule.hostTypes || rule.mdns, rule.icon);
    }
  });
});
