import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { brandDomains, inferLogoDomain, isRandomMac, logoHints, mdnsServiceTypes } from '../logoInference.js';
import type { LanHost } from '../../types/api.js';

function host(overrides: Partial<LanHost>): LanHost {
  return {
    id: 'ether-00:00:5e:00:53:01', primary_name: '', primary_name_manual: false, host_type: 'workstation',
    l2ident: { id: '00:00:5E:00:53:01', type: 'mac_address' }, vendor_name: '', persistent: false,
    reachable: true, last_time_reachable: 0, active: true, last_activity: 0, first_activity: 0,
    names: [], l3connectivities: [], ...overrides,
  };
}

describe('inferLogoDomain', () => {
  it('maps registry vendor names to the brand domain', () => {
    assert.equal(inferLogoDomain({ vendor: 'Apple, Inc.' }), 'apple.com');
    assert.equal(inferLogoDomain({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.' }), 'tp-link.com');
    assert.equal(inferLogoDomain({ vendor: 'TP-Link Systems Inc' }), 'tp-link.com');
    assert.equal(inferLogoDomain({ vendor: 'Lumi United Technology Co., Ltd' }), 'aqara.com');
    assert.equal(inferLogoDomain({ vendor: 'Hangzhou BroadLink Technology Co., Ltd' }), 'ibroadlink.com');
    assert.equal(inferLogoDomain({ vendor: 'Freebox SAS' }), 'free.fr');
  });

  it('does not show the logo of a chip or Wi-Fi module maker', () => {
    for (const vendor of ['Espressif Inc.', 'Intel Corporate', 'LiteON', 'Cloud Network Technology Singapore Pte. Ltd.', 'AzureWave Technology Inc.']) {
      assert.equal(inferLogoDomain({ vendor }), null, vendor);
    }
    assert.equal(inferLogoDomain({ vendor: 'Espressif Inc.', names: ['shelly-plug-0001'] }), 'shelly.com');
    assert.equal(inferLogoDomain({ vendor: 'Espressif Inc.', mdnsServices: ['ewelink'] }), 'sonoff.tech');
  });

  it('prefers a name typed by the user, then the hardware maker, then announced names', () => {
    assert.equal(inferLogoDomain({ manualName: 'Sonos cuisine', vendor: 'Apple, Inc.' }), 'sonos.com');
    assert.equal(inferLogoDomain({ vendor: 'Raspberry Pi Trading Ltd', names: ['homeassistant'] }), 'raspberrypi.com');
    assert.equal(inferLogoDomain({ names: ['homeassistant'] }), 'home-assistant.io');
  });

  it('uses UPnP manufacturers and brand-specific mDNS services when the MAC vendor is missing', () => {
    assert.equal(inferLogoDomain({ upnpManufacturer: 'Signify' }), 'philips-hue.com');
    assert.equal(inferLogoDomain({ mdnsServices: ['hap', 'companion-link'] }), 'apple.com');
    assert.equal(inferLogoDomain({ mdnsServices: ['hue', 'matter'] }), 'philips-hue.com');
  });

  it('ignores protocols published by several brands', () => {
    assert.equal(inferLogoDomain({ mdnsServices: ['airplay', 'raop', 'googlecast', 'androidtvremote2', 'hap', 'matter'] }), null);
  });

  it('no longer guesses a brand from the device type alone', () => {
    assert.equal(inferLogoDomain({ hostType: 'television' }), null);
    assert.equal(inferLogoDomain({ hostType: 'freebox_player' }), 'free.fr');
  });

  it('only matches short brand words as whole words', () => {
    for (const name of ['decodeur-salon', 'switch-bureau', 'duplex-etage', 'api2-serveur', 'php-dev', 'honest-pc']) {
      assert.equal(inferLogoDomain({ names: [name] }), null, name);
    }
    assert.equal(inferLogoDomain({ names: ['deco-m5-salon'] }), 'tp-link.com');
    assert.equal(inferLogoDomain({ names: ['usw-lite-8'] }), 'ui.com');
    assert.equal(inferLogoDomain({ names: ['ps5_salon'] }), 'sony.com');
    assert.equal(inferLogoDomain({ names: ['raspberrypi'] }), 'raspberrypi.com');
  });

  it('keeps the brand list sorted and unique for the editor suggestions', () => {
    assert.deepEqual(brandDomains, [...new Set(brandDomains)].sort());
    assert.ok(brandDomains.includes('aqara.com'));
  });
});

describe('logoHints', () => {
  it('detects random MAC addresses and ignores their vendor', () => {
    assert.equal(isRandomMac('02:00:00:00:00:01'), true);
    assert.equal(isRandomMac('DA-00-00-00-00-01'), true);
    assert.equal(isRandomMac('00:00:5E:00:53:01'), false);
    assert.equal(isRandomMac(undefined), false);
    const hints = logoHints(host({ l2ident: { id: '02:00:00:00:00:01', type: 'mac_address' }, vendor_name: 'Apple, Inc.' }));
    assert.equal(hints.vendor, undefined);
  });

  it('collects names, UPnP manufacturer and mDNS service types', () => {
    const hints = logoHints(host({
      primary_name: 'Lampe salon', default_name: 'Lampe salon', primary_name_manual: true,
      names: [{ name: 'Lampe salon', source: 'dhcp' }, { name: 'hue-bridge-0001', source: 'mdns' }],
      vendor_name: 'Philips Lighting BV',
      info: {
        mdns: { 'Service: hue': 'Bridge.local', 'Service: matter': 'x.local', 'Service:  Ma Lampe': 'y.local' },
        upnp: { manufacturer: 'Signify' },
      },
    }));
    assert.deepEqual(hints, {
      manualName: 'Lampe salon',
      names: ['Lampe salon', 'hue-bridge-0001'],
      vendor: 'Philips Lighting BV',
      upnpManufacturer: 'Signify',
      mdnsServices: ['hue', 'matter'],
      hostType: 'workstation',
    });
    assert.equal(inferLogoDomain(hints), 'philips-hue.com');
  });

  it('reads mDNS service types from Freebox keys or from a filtered list, never instance names', () => {
    assert.deepEqual(mdnsServiceTypes({ 'Service: hue': 'Bridge.local', 'Service:  Ma Lampe': 'y.local' }), ['hue']);
    assert.deepEqual(mdnsServiceTypes(['_airplay._tcp', '_hue._tcp.local.', 'Salon de test._hue._tcp', 'hue']), ['airplay', 'hue']);
    assert.deepEqual(mdnsServiceTypes({ services: ['_sonos._tcp'], instance: '_shelly._tcp' }), ['sonos']);
    assert.deepEqual(mdnsServiceTypes('_hue._tcp'), []);
    assert.deepEqual(mdnsServiceTypes(null), []);
  });

  it('reads only the UPnP manufacturer', () => {
    const hints = logoHints(host({
      info: { upnp: { manufacturer: 'Sonos, Inc.', serialNumber: 'TEST-0001', friendlyName: 'Apple test' } },
    }));
    assert.equal(hints.upnpManufacturer, 'Sonos, Inc.');
    assert.ok(!JSON.stringify(hints).includes('TEST-0001'));
    assert.ok(!JSON.stringify(hints).includes('Apple test'));
    assert.equal(inferLogoDomain(hints), 'sonos.com');
    assert.equal(logoHints(host({ info: { upnp: ['Sonos'] as unknown as Record<string, unknown> } })).upnpManufacturer, undefined);
  });

  it('tolerates hosts without discovery data', () => {
    const hints = logoHints(host({ names: undefined as unknown as LanHost['names'] }));
    assert.deepEqual(hints.names, []);
    assert.deepEqual(hints.mdnsServices, []);
    assert.equal(inferLogoDomain(hints), null);
  });
});
