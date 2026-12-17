import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Device } from '../../types';
import { computeNetworkLayout } from '../networkLayout.js';
import {
  computeNetworkHighlight,
  countNetworkFilterOptions,
  hasActiveSpotlightFilter,
  matchesSpotlightFilter,
  normalizeSearchText,
  type NetworkSpotlightFilter,
} from '../networkHighlight.js';

function makeDevice(overrides: Partial<Device> & { id: string }): Device {
  return {
    name: overrides.id,
    type: 'iot',
    connection: 'wifi',
    speedDown: 0,
    speedUp: 0,
    active: true,
    ...overrides,
  };
}

const EMPTY_SPOTLIGHT: NetworkSpotlightFilter = {
  band: null,
  signal: null,
  query: '',
};

function buildSampleTopology() {
  const devices: Device[] = [
    makeDevice({
      id: 'rep-salon',
      name: 'Répéteur Salon',
      connection: 'ethernet',
      type: 'repeater',
      isRepeater: true,
      ip: '192.168.1.50',
      mac: 'AA:BB:CC:DD:EE:01',
    }),
    makeDevice({
      id: 'rep-garage',
      name: 'Répéteur Garage',
      connection: 'wifi',
      type: 'repeater',
      isRepeater: true,
      accessPoint: { band: '5g', signal: -65 },
      ip: '192.168.1.51',
      mac: 'AA:BB:CC:DD:EE:02',
    }),
    makeDevice({
      id: 'cam-entree',
      name: 'Caméra Entrée',
      connection: 'wifi',
      type: 'camera',
      parentId: 'rep-salon',
      accessPoint: { band: '2d4g', signal: -75 },
      ip: '192.168.1.101',
      mac: '11:22:33:44:55:01',
    }),
    makeDevice({
      id: 'iphone-jf',
      name: 'iPhone JF',
      connection: 'wifi',
      type: 'phone',
      parentId: 'rep-salon',
      accessPoint: { band: '5g', signal: -52 },
      ip: '192.168.1.102',
      mac: '11:22:33:44:55:02',
    }),
    makeDevice({
      id: 'apple-tv',
      name: 'Apple TV',
      connection: 'ethernet',
      type: 'tv',
      parentId: 'rep-salon',
      ip: '192.168.1.103',
      mac: '11:22:33:44:55:03',
    }),
    makeDevice({
      id: 'macbook-pro',
      name: 'MacBook Pro',
      connection: 'wifi',
      type: 'laptop',
      accessPoint: { band: '6g', signal: -58 },
      ip: '192.168.1.104',
      mac: '11:22:33:44:55:04',
    }),
    makeDevice({
      id: 'tele-chambre',
      name: 'Télé Chambre',
      connection: 'wifi',
      type: 'tv',
      parentId: 'rep-garage',
      accessPoint: { band: '2d4g', signal: -64 },
      ip: '192.168.1.105',
      mac: '11:22:33:44:55:05',
    }),
    makeDevice({
      id: 'offline-plug',
      name: 'Prise Éteinte',
      connection: 'wifi',
      type: 'plug',
      active: false,
      accessPoint: { band: '2d4g', signal: -78 },
      ip: '192.168.1.106',
      mac: '11:22:33:44:55:06',
    }),
  ];

  return computeNetworkLayout(devices, 'all');
}

describe('networkHighlight', () => {
  it('normalizes accents and whitespace for French searches', () => {
    assert.equal(normalizeSearchText('  Répéteur Salon '), 'repeteur salon');
    assert.equal(normalizeSearchText('Caméra Entrée'), 'camera entree');
    assert.equal(normalizeSearchText('Télé'), 'tele');
  });

  it('returns inactive none mode when no focus or spotlight filter is active', () => {
    const layout = buildSampleTopology();
    assert.equal(hasActiveSpotlightFilter(EMPTY_SPOTLIGHT), false);

    const res = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: EMPTY_SPOTLIGHT,
    });

    assert.equal(res.isActive, false);
    assert.equal(res.mode, 'none');
    assert.equal(res.matchCount, layout.nodes.length);
  });

  it('keeps existing focus highlight for repeater selection including ancestors and descendants', () => {
    const layout = buildSampleTopology();

    const res = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: 'rep-salon',
      spotlight: EMPTY_SPOTLIGHT,
    });

    assert.equal(res.isActive, true);
    assert.equal(res.mode, 'focus');
    assert.ok(res.visibleNodeIds.has('isp'));
    assert.ok(res.visibleNodeIds.has('hub'));
    assert.ok(res.visibleNodeIds.has('rep-salon'));
    assert.ok(res.visibleNodeIds.has('cam-entree'));
    assert.ok(res.visibleNodeIds.has('iphone-jf'));
    assert.ok(res.visibleNodeIds.has('apple-tv'));
    assert.equal(res.visibleNodeIds.has('macbook-pro'), false);
    assert.equal(res.visibleNodeIds.has('rep-garage'), false);
    assert.ok(res.visibleEdgeIds.has('isp->hub'));
    assert.ok(res.visibleEdgeIds.has('hub->rep-salon'));
    assert.ok(res.visibleEdgeIds.has('rep-salon->cam-entree'));
    assert.ok(res.highlightedGroupRepeaterIds.has('rep-salon'));
  });

  it('filters by frequency band (2.4GHz, 5GHz, 6GHz, ethernet) and keeps ancestor repeaters visible', () => {
    const layout = buildSampleTopology();

    // 2.4 GHz: cam-entree, tele-chambre, offline-plug
    const res24 = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, band: '2.4GHz' },
    });

    assert.equal(res24.isActive, true);
    assert.equal(res24.mode, 'filter');
    assert.equal(res24.matchCount, 3);
    assert.deepEqual(
      new Set(res24.matchedNodeIds),
      new Set(['cam-entree', 'tele-chambre', 'offline-plug'])
    );
    // Ancestor repeaters stay un-dimmed even though neither is on 2.4GHz
    assert.ok(res24.visibleNodeIds.has('rep-salon'));
    assert.ok(res24.visibleNodeIds.has('rep-garage'));
    assert.ok(res24.visibleNodeIds.has('hub'));
    assert.ok(res24.visibleNodeIds.has('isp'));
    assert.equal(res24.highlightedNodeIds.has('rep-salon'), false);
    assert.ok(res24.highlightedGroupRepeaterIds.has('rep-salon'));
    assert.ok(res24.highlightedGroupRepeaterIds.has('rep-garage'));
    // Unrelated siblings stay dimmed
    assert.equal(res24.visibleNodeIds.has('iphone-jf'), false);
    assert.equal(res24.visibleNodeIds.has('macbook-pro'), false);

    // 6 GHz: only macbook-pro -> neither repeater group stays highlighted
    const res6 = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, band: '6GHz' },
    });
    assert.deepEqual(new Set(res6.matchedNodeIds), new Set(['macbook-pro']));
    assert.equal(res6.visibleNodeIds.has('rep-salon'), false);
    assert.equal(res6.highlightedGroupRepeaterIds.size, 0);

    // Ethernet: rep-salon and apple-tv
    const resEth = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, band: 'ethernet' },
    });
    assert.deepEqual(new Set(resEth.matchedNodeIds), new Set(['rep-salon', 'apple-tv']));
    assert.ok(resEth.highlightedNodeIds.has('rep-salon'));
    assert.ok(resEth.highlightedNodeIds.has('apple-tv'));
    assert.equal(resEth.visibleNodeIds.has('cam-entree'), false);
  });

  it('filters active Wi-Fi devices by signal strength level (Fort, Moyen, Faible)', () => {
    const layout = buildSampleTopology();

    const fort = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, signal: 'Fort' },
    });
    assert.deepEqual(new Set(fort.matchedNodeIds), new Set(['iphone-jf', 'macbook-pro']));

    const moyen = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, signal: 'Moyen' },
    });
    assert.deepEqual(new Set(moyen.matchedNodeIds), new Set(['rep-garage', 'tele-chambre']));

    // Offline Wi-Fi and Ethernet devices are excluded from signal filter
    const faible = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, signal: 'Faible' },
    });
    assert.deepEqual(new Set(faible.matchedNodeIds), new Set(['cam-entree']));
    assert.equal(faible.matchedNodeIds.has('offline-plug'), false);
  });

  it('searches across name (accent-insensitive), IP, and MAC address', () => {
    const layout = buildSampleTopology();

    const byAccentlessName = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, query: 'camera' },
    });
    assert.deepEqual(new Set(byAccentlessName.matchedNodeIds), new Set(['cam-entree']));

    const byIp = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, query: '192.168.1.104' },
    });
    assert.deepEqual(new Set(byIp.matchedNodeIds), new Set(['macbook-pro']));

    const byMac = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { ...EMPTY_SPOTLIGHT, query: 'dd:ee:02' },
    });
    assert.deepEqual(new Set(byMac.matchedNodeIds), new Set(['rep-garage']));
  });

  it('combines filters with AND semantics and reports zero matches cleanly', () => {
    const layout = buildSampleTopology();

    const combined = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { band: '2.4GHz', signal: 'Faible', query: '' },
    });
    assert.equal(combined.isActive, true);
    assert.equal(combined.matchCount, 1);
    assert.deepEqual(new Set(combined.matchedNodeIds), new Set(['cam-entree']));

    const noMatch = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: null,
      spotlight: { band: '6GHz', signal: 'Faible', query: '' },
    });
    assert.equal(noMatch.isActive, true);
    assert.equal(noMatch.mode, 'filter');
    assert.equal(noMatch.matchCount, 0);
    assert.equal(noMatch.visibleNodeIds.size, 0);
    assert.equal(noMatch.visibleEdgeIds.size, 0);

    // Verify matchesSpotlightFilter directly as well
    const cam = layout.nodes.find((n) => n.device.id === 'cam-entree')!.device;
    assert.equal(
      matchesSpotlightFilter(cam, { band: '2.4GHz', signal: 'Faible', query: 'entree' }),
      true
    );
    assert.equal(
      matchesSpotlightFilter(cam, { band: '5GHz', signal: 'Faible', query: 'entree' }),
      false
    );
  });

  it('lets hover temporarily inspect a node while filter is active and ignores selectedId during filtering', () => {
    const layout = buildSampleTopology();
    const spotlight: NetworkSpotlightFilter = { ...EMPTY_SPOTLIGHT, band: '5GHz' };

    // selectedId should not override active filter
    const withSelection = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: null,
      selectedId: 'apple-tv',
      spotlight,
    });
    assert.equal(withSelection.mode, 'filter');
    assert.deepEqual(new Set(withSelection.matchedNodeIds), new Set(['rep-garage', 'iphone-jf']));

    // hoveredId temporarily switches to focus mode
    const withHover = computeNetworkHighlight({
      nodes: layout.nodes,
      edges: layout.edges,
      hoveredId: 'apple-tv',
      selectedId: null,
      spotlight,
    });
    assert.equal(withHover.mode, 'focus');
    assert.ok(withHover.visibleNodeIds.has('apple-tv'));
    assert.ok(withHover.visibleNodeIds.has('rep-salon'));
  });

  it('counts band and active signal filter options accurately', () => {
    const layout = buildSampleTopology();
    const counts = countNetworkFilterOptions(layout.nodes);

    assert.deepEqual(counts.bands, {
      '2.4GHz': 3, // cam-entree, tele-chambre, offline-plug
      '5GHz': 2,   // rep-garage, iphone-jf
      '6GHz': 1,   // macbook-pro
      ethernet: 2, // rep-salon, apple-tv
    });
    assert.deepEqual(counts.signals, {
      Fort: 2,   // iphone-jf (-52), macbook-pro (-58)
      Moyen: 2,  // rep-garage (-65), tele-chambre (-64)
      Faible: 1, // cam-entree (-75); offline-plug (-78) is inactive
    });
  });
});
