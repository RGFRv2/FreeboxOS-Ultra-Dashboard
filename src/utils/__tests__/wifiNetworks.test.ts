import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildWifiNetworks, type ExtendedBss } from '../wifiNetworks.js';
import type { WifiAp } from '../../types/api.js';

const NO_DEVICES = { '2.4GHz': 0, '5GHz': 0, '6GHz': 0 };

function bss(
  id: string,
  phyId: number,
  status: Partial<ExtendedBss['status']>,
  config: Partial<ExtendedBss['config']> = {}
): ExtendedBss {
  return {
    id,
    phy_id: phyId,
    status: { state: 'active', sta_count: 0, ...status } as ExtendedBss['status'],
    config: {
      enabled: true,
      use_default_config: true,
      ssid: 'Maison',
      hide_ssid: false,
      encryption: 'wpa2_psk_ccmp',
      ...config,
    },
  };
}

function ap(id: number, band: WifiAp['config']['band'], status: Partial<WifiAp['status']> = {}): WifiAp {
  return {
    id,
    name: `ap${id}`,
    status: {
      state: 'active',
      channel_width: 0,
      primary_channel: 0,
      secondary_channel: 0,
      dfs_cac_remaining_time: 0,
      ...status,
    },
    config: { band, channel_width: '', primary_channel: 0, secondary_channel: 0 },
  };
}

describe('buildWifiNetworks', () => {
  it('keeps every radio when each one only exposes a BSS flagged as secondary (#76)', () => {
    // Reported on Delta then Ultra: the card showed "Aucun réseau WiFi configuré"
    // once secondary BSSes were skipped unconditionally.
    const networks = buildWifiNetworks(
      [
        bss('aa:00', 0, { band: '2G4', is_main_bss: false }),
        bss('aa:01', 1, { band: '5G', is_main_bss: false }),
        bss('aa:02', 2, { band: '6G', is_main_bss: false }),
      ],
      [],
      NO_DEVICES
    );

    assert.deepEqual(
      networks.map((n) => [n.id, n.band]),
      [
        ['aa:02', '6GHz'],
        ['aa:01', '5GHz'],
        ['aa:00', '2.4GHz'],
      ]
    );
  });

  it('skips a guest BSS when its radio also has a main BSS', () => {
    const networks = buildWifiNetworks(
      [
        bss('guest', 1, { band: '5G', is_main_bss: false }, { ssid: 'Invités' }),
        bss('main', 1, { band: '5G', is_main_bss: true }),
      ],
      [],
      NO_DEVICES
    );

    assert.deepEqual(networks.map((n) => n.id), ['main']);
    assert.equal(networks[0].ssid, 'Maison');
  });

  it('shows both 5 GHz radios that share one SSID, each with its own client count', () => {
    const networks = buildWifiNetworks(
      [
        bss('r1', 1, { band: '5G', is_main_bss: true, sta_count: 3 }),
        bss('r2', 2, { band: '5G', is_main_bss: true, sta_count: 1 }),
      ],
      [ap(1, '5g', { channel_width: 80 }), ap(2, '5g', { channel_width: 160 })],
      { '2.4GHz': 0, '5GHz': 4, '6GHz': 0 }
    );

    assert.deepEqual(
      networks.map((n) => [n.id, n.channelWidth, n.connectedDevices]),
      [
        ['r1', 80, 3],
        ['r2', 160, 1],
      ]
    );
  });

  it('reads the band from the access point when the BSS has neither band nor is_main_bss', () => {
    const legacy = bss('old', 0, {});
    delete (legacy.status as { is_main_bss?: boolean }).is_main_bss;

    const networks = buildWifiNetworks([legacy], [ap(0, '5g')], NO_DEVICES);

    assert.equal(networks.length, 1);
    assert.equal(networks[0].band, '5GHz');
  });

  it('ignores disabled BSSes', () => {
    const networks = buildWifiNetworks(
      [bss('off', 0, { band: '2G4', is_main_bss: true }, { enabled: false })],
      [],
      NO_DEVICES
    );

    assert.deepEqual(networks, []);
  });

  it('marks a radio in DFS radar check as active with the time left', () => {
    const networks = buildWifiNetworks(
      [bss('dfs', 1, { band: '5G', is_main_bss: true, state: 'phy_stopped' })],
      [ap(1, '5g', { state: 'dfs', dfs_cac_remaining_time: 420 })],
      NO_DEVICES
    );

    assert.equal(networks[0].active, true);
    assert.equal(networks[0].dfsRemaining, 420);
  });
});
