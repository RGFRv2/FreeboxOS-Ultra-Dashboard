import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNetworkLayout,
  fitNetworkView,
  getNetworkColumnLimit,
  CARD_WIDTH,
  CARD_HEIGHT,
  REPEATER_CARD_HEIGHT,
  HUB_HALF_WIDTH,
  type NetworkLayoutResult,
} from '../networkLayout.js';
import type { Device } from '../../types';

function makeDevice(overrides: Partial<Device> & { id: string }): Device {
  return {
    name: overrides.id,
    type: 'iot',
    connection: 'wifi',
    rateDown: 0,
    rateUp: 0,
    active: true,
    ...overrides,
  };
}

interface Box {
  label: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function sampleEdgePathPoints(pathD: string): Array<{ x: number; y: number }> {
  const tokens = pathD.match(/[MLQC]|-?\d+(?:\.\d+)?/g) ?? [];
  const points: Array<{ x: number; y: number }> = [];
  let idx = 0;
  let curr = { x: 0, y: 0 };
  const SAMPLES = 25;

  while (idx < tokens.length) {
    const cmd = tokens[idx++];
    if (cmd === 'M') {
      curr = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      points.push(curr);
    } else if (cmd === 'L') {
      const target = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      for (let s = 1; s <= SAMPLES; s++) {
        const t = s / SAMPLES;
        points.push({
          x: curr.x + (target.x - curr.x) * t,
          y: curr.y + (target.y - curr.y) * t,
        });
      }
      curr = target;
    } else if (cmd === 'Q') {
      const ctrl = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      const target = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      for (let s = 1; s <= SAMPLES; s++) {
        const t = s / SAMPLES;
        const mt = 1 - t;
        points.push({
          x: mt * mt * curr.x + 2 * mt * t * ctrl.x + t * t * target.x,
          y: mt * mt * curr.y + 2 * mt * t * ctrl.y + t * t * target.y,
        });
      }
      curr = target;
    } else if (cmd === 'C') {
      const c1 = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      const c2 = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      const target = { x: parseFloat(tokens[idx++]), y: parseFloat(tokens[idx++]) };
      for (let s = 1; s <= SAMPLES; s++) {
        const t = s / SAMPLES;
        const mt = 1 - t;
        points.push({
          x:
            mt * mt * mt * curr.x +
            3 * mt * mt * t * c1.x +
            3 * mt * t * t * c2.x +
            t * t * t * target.x,
          y:
            mt * mt * mt * curr.y +
            3 * mt * mt * t * c1.y +
            3 * mt * t * t * c2.y +
            t * t * t * target.y,
        });
      }
      curr = target;
    }
  }

  return points;
}

function assertNoEdgeCrossesAnyCard(layout: NetworkLayoutResult, boxes: Box[]) {
  for (const edge of layout.edges) {
    const pts = sampleEdgePathPoints(edge.pathD);
    assert.ok(pts.length >= 2, `Edge ${edge.id} produced no path points`);
    for (const pt of pts) {
      const distFromStart = Math.hypot(pt.x - edge.from.x, pt.y - edge.from.y);
      const distFromEnd = Math.hypot(pt.x - edge.to.x, pt.y - edge.to.y);
      if (distFromStart <= 1 || distFromEnd <= 1) continue;

      for (const box of boxes) {
        const inside =
          pt.x > box.left + 0.01 &&
          pt.x < box.right - 0.01 &&
          pt.y > box.top + 0.01 &&
          pt.y < box.bottom - 0.01;
        assert.equal(
          inside,
          false,
          `Edge "${edge.id}" crosses card "${box.label}" at (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`
        );
      }
    }
  }
}

function assertNoOverlaps(layout: NetworkLayoutResult) {
  const boxes: Box[] = [
    {
      label: 'ISP',
      left: layout.ispPos.x - 45,
      right: layout.ispPos.x + 45,
      top: layout.ispPos.y - 35,
      bottom: layout.ispPos.y + 45,
    },
    {
      label: 'FreeboxHub',
      left: layout.hubPos.x - 60,
      right: layout.hubPos.x + 60,
      top: layout.hubPos.y - 50,
      bottom: layout.hubPos.y + 60,
    },
  ];

  for (const node of layout.nodes) {
    const h = node.isRepeaterNode ? REPEATER_CARD_HEIGHT : CARD_HEIGHT;
    boxes.push({
      label: node.device.id,
      left: node.x - CARD_WIDTH / 2,
      right: node.x + CARD_WIDTH / 2,
      top: node.y - h / 2,
      bottom: node.y + h / 2,
    });
  }

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const xOverlap = a.left < b.right && a.right > b.left;
      const yOverlap = a.top < b.bottom && a.bottom > b.top;
      assert.equal(
        xOverlap && yOverlap,
        false,
        `Bounding boxes overlap between "${a.label}" (${JSON.stringify(a)}) and "${b.label}" (${JSON.stringify(b)})`
      );
    }
  }

  // Geometric guarantee: no routed edge crosses through any card box
  assertNoEdgeCrossesAnyCard(layout, boxes);

  // Also ensure distinct repeater group frames do not overlap each other
  // (when neither repeater is an ancestor of the other)
  const parentById = new Map(layout.nodes.map((n) => [n.device.id, n.parentId]));
  const isAncestor = (anc: string, desc: string): boolean => {
    let curr = parentById.get(desc);
    while (curr && curr !== 'hub') {
      if (curr === anc) return true;
      curr = parentById.get(curr);
    }
    return false;
  };

  for (let i = 0; i < layout.repeaterGroups.length; i++) {
    for (let j = i + 1; j < layout.repeaterGroups.length; j++) {
      const ga = layout.repeaterGroups[i];
      const gb = layout.repeaterGroups[j];
      if (isAncestor(ga.repeaterId, gb.repeaterId) || isAncestor(gb.repeaterId, ga.repeaterId)) {
        continue;
      }
      const xOverlap = ga.x < gb.x + gb.width && ga.x + ga.width > gb.x;
      const yOverlap = ga.y < gb.y + gb.height && ga.y + ga.height > gb.y;
      assert.equal(
        xOverlap && yOverlap,
        false,
        `Repeater group boxes overlap: ${ga.repeaterId} vs ${gb.repeaterId}`
      );
    }
  }
}

describe('computeNetworkLayout', () => {
  it('packs the three wired clients around the two repeaters in the 27-device layout', () => {
    const devices = [
      makeDevice({ id: 'garage', isRepeater: true }),
      makeDevice({ id: 'salon', isRepeater: true }),
      makeDevice({ id: 'meter', parentId: 'garage' }),
      ...Array.from({ length: 17 }, (_, i) => makeDevice({ id: 'room-' + i, parentId: 'salon' })),
      ...Array.from({ length: 3 }, (_, i) => makeDevice({ id: 'wired-' + i, connection: 'ethernet' })),
      ...Array.from({ length: 4 }, (_, i) => makeDevice({ id: 'wireless-' + i })),
    ];
    for (const limit of [3, 4, 5] as const) {
      const layout = computeNetworkLayout(devices, 'active', limit);
      assertNoOverlaps(layout);
      assert.equal(new Set(layout.nodes.map(n => n.device.id)).size, devices.length);
      const clients = layout.nodes.filter(n => n.parentId === 'salon');
      assert.equal(new Set(clients.map(n => n.x)).size, limit);
      assert.equal(new Set(clients.map(n => n.y)).size, Math.ceil(17 / limit));
      if (limit !== 5) continue;
      const garage = layout.nodes.find(n => n.device.id === 'garage')!;
      const salon = layout.nodes.find(n => n.device.id === 'salon')!;
      const wired = layout.nodes.filter(n => n.device.connection === 'ethernet');
      assert.ok(wired.every(n => n.parentId === 'hub' && n.x === salon.x && n.y > garage.y));
      assert.equal(wired.filter(n => n.y < salon.y).length, 2);
      assert.equal(wired.filter(n => n.y > salon.y).length, 1);
      const wireless = layout.nodes.filter(n => n.device.id.startsWith('wireless-'));
      assert.equal(new Set(wireless.map(n => n.y)).size, 1);
      assert.ok(layout.height < 1050);
    }
  });

  it('links repeater clients to the repeater node coordinates instead of the Freebox hub', () => {
    const devices: Device[] = [
      makeDevice({ id: 'eth-1', name: 'Gateway', connection: 'ethernet', type: 'desktop' }),
      makeDevice({
        id: 'rep-1',
        name: 'Repeteur Wifi Freebox',
        connection: 'ethernet',
        type: 'repeater',
        isRepeater: true,
      }),
      makeDevice({
        id: 'rep-client-wifi',
        name: 'iPhone JF',
        connection: 'wifi',
        type: 'phone',
        parentId: 'rep-1',
      }),
      makeDevice({
        id: 'rep-client-eth',
        name: 'Apple TV',
        connection: 'ethernet',
        type: 'tv',
        parentId: 'rep-1',
      }),
      makeDevice({
        id: 'direct-wifi',
        name: 'Google-Nest-Mini',
        connection: 'wifi',
        type: 'iot',
      }),
    ];

    const layout = computeNetworkLayout(devices, 'active');
    assertNoOverlaps(layout);

    assert.equal(layout.stats.repeaterCount, 1);
    assert.equal(layout.stats.repeaterClientCount, 2);
    assert.equal(layout.repeaterGroups.length, 1);

    const repNode = layout.nodes.find((n) => n.device.id === 'rep-1');
    const repEdge = layout.edges.find((e) => e.targetId === 'rep-1');
    const clientWifiNode = layout.nodes.find((n) => n.device.id === 'rep-client-wifi');
    const clientWifiEdge = layout.edges.find((e) => e.targetId === 'rep-client-wifi');
    const clientEthEdge = layout.edges.find((e) => e.targetId === 'rep-client-eth');
    const directEdge = layout.edges.find((e) => e.targetId === 'direct-wifi');

    assert.ok(repNode);
    assert.ok(clientWifiNode);
    assert.equal(repNode.childCount, 2);
    assert.deepEqual(repEdge?.from, { x: layout.hubPos.x + HUB_HALF_WIDTH, y: layout.hubPos.y });
    assert.deepEqual(repEdge?.to, { x: repNode.x - CARD_WIDTH / 2, y: repNode.y });
    assert.deepEqual(clientWifiEdge?.from, { x: repNode.x + CARD_WIDTH / 2, y: repNode.y });
    assert.deepEqual(clientWifiEdge?.to, { x: clientWifiNode.x - CARD_WIDTH / 2, y: clientWifiNode.y });
    assert.deepEqual(clientEthEdge?.from, { x: repNode.x + CARD_WIDTH / 2, y: repNode.y });
    assert.deepEqual(directEdge?.from, { x: layout.hubPos.x + HUB_HALF_WIDTH, y: layout.hubPos.y });
  });

  it('retains an inactive ancestor repeater under active filter when its children are active', () => {
    const devices: Device[] = [
      makeDevice({
        id: 'rep-inactive',
        name: 'Repeteur Wifi Freebox',
        connection: 'ethernet',
        type: 'repeater',
        isRepeater: true,
        active: false,
      }),
      makeDevice({
        id: 'child-active',
        name: 'Camera-E1',
        connection: 'wifi',
        active: true,
        parentId: 'rep-inactive',
      }),
      makeDevice({
        id: 'child-inactive',
        name: 'Old-Phone',
        connection: 'wifi',
        active: false,
        parentId: 'rep-inactive',
      }),
    ];

    const layout = computeNetworkLayout(devices, 'active');
    assertNoOverlaps(layout);
    const ids = new Set(layout.nodes.map((n) => n.device.id));
    assert.equal(ids.has('rep-inactive'), true);
    assert.equal(ids.has('child-active'), true);
    assert.equal(ids.has('child-inactive'), false);
  });

  it('guarantees zero overlap on a 23-device home network matching the user topology', () => {
    const devices: Device[] = [
      makeDevice({ id: 'eth-tv', name: '2C1B3A509B5D', connection: 'ethernet', type: 'tv' }),
      makeDevice({ id: 'eth-gw', name: 'Gateway', connection: 'ethernet', type: 'desktop' }),
      makeDevice({ id: 'eth-rob', name: 'robinetflix', connection: 'ethernet', type: 'desktop' }),
      makeDevice({ id: 'eth-zom', name: 'Zombi', connection: 'ethernet', type: 'desktop' }),
      makeDevice({
        id: 'rep-main',
        name: 'Repeteur Wifi Freebox',
        connection: 'ethernet',
        type: 'repeater',
        isRepeater: true,
      }),
      // 10 devices attached to repeater
      ...[
        'Camera-E1-0BEB',
        'Camera-G100-4C7A',
        'Camera-Hub-G5Pro-017F',
        'CLE LINKY',
        'roborock-vacuum-a117',
        'Volet cour',
        'Volet cuisine',
        'Volet garage',
        'Tele',
        'Switch',
      ].map((name, i) =>
        makeDevice({
          id: `rep-c-${i}`,
          name,
          connection: 'wifi',
          parentId: 'rep-main',
        })
      ),
      // 8 direct Wi-Fi devices on Freebox
      ...[
        'EPSON654CD3',
        'Google-Nest-Mini',
        'HONOR-Pad-10',
        'iPad jeanflo',
        'Ipad-de-Louann',
        'iPhone JF',
        'wlan0',
        'zombi-AQ756',
      ].map((name, i) =>
        makeDevice({
          id: `wifi-d-${i}`,
          name,
          connection: 'wifi',
        })
      ),
    ];

    const layout = computeNetworkLayout(devices, 'active');
    assertNoOverlaps(layout);
    assert.equal(layout.nodes.length, 23);
    assert.equal(layout.stats.repeaterClientCount, 10);
  });

  it('guarantees zero overlap on a 50-device multi-repeater network with daisy-chained repeater', () => {
    const devices: Device[] = [];
    for (let i = 0; i < 6; i++) {
      devices.push(makeDevice({ id: `eth-${i}`, name: `Eth-${i}`, connection: 'ethernet' }));
    }
    devices.push(
      makeDevice({ id: 'rep-1', name: 'Rep-1', connection: 'ethernet', isRepeater: true }),
      makeDevice({ id: 'rep-2', name: 'Rep-2', connection: 'wifi', isRepeater: true }),
      makeDevice({
        id: 'rep-3-daisy',
        name: 'Rep-3-Mesh',
        connection: 'wifi',
        isRepeater: true,
        parentId: 'rep-1',
      })
    );
    for (let i = 0; i < 14; i++) {
      devices.push(makeDevice({ id: `r1-c-${i}`, name: `R1-Client-${i}`, parentId: 'rep-1' }));
    }
    for (let i = 0; i < 9; i++) {
      devices.push(makeDevice({ id: `r2-c-${i}`, name: `R2-Client-${i}`, parentId: 'rep-2' }));
    }
    for (let i = 0; i < 4; i++) {
      devices.push(makeDevice({ id: `r3-c-${i}`, name: `R3-Client-${i}`, parentId: 'rep-3-daisy' }));
    }
    for (let i = 0; i < 14; i++) {
      devices.push(makeDevice({ id: `dw-${i}`, name: `Direct-Wifi-${i}`, connection: 'wifi' }));
    }

    const layout = computeNetworkLayout(devices, 'all');
    assertNoOverlaps(layout);
    assert.equal(layout.nodes.length, 50);
  });

  it('guarantees zero overlap on a 20-device network without repeaters', () => {
    const devices: Device[] = Array.from({ length: 20 }, (_, i) =>
      makeDevice({
        id: `dev-${i}`,
        name: `Device-${i}`,
        connection: i < 5 ? 'ethernet' : 'wifi',
      })
    );

    const layout = computeNetworkLayout(devices, 'active');
    assertNoOverlaps(layout);
    assert.equal(layout.stats.repeaterCount, 0);
    assert.equal(layout.repeaterGroups.length, 0);
  });

  it('handles repeater with 0 clients and empty network cleanly', () => {
    const singleEmptyRep = computeNetworkLayout(
      [makeDevice({ id: 'rep-empty', name: 'Repeteur', connection: 'ethernet', isRepeater: true })],
      'active'
    );
    assertNoOverlaps(singleEmptyRep);
    assert.equal(singleEmptyRep.stats.repeaterCount, 1);
    assert.equal(singleEmptyRep.stats.repeaterClientCount, 0);
    assert.equal(singleEmptyRep.repeaterGroups.length, 0);

    const empty = computeNetworkLayout([], 'active');
    assert.equal(empty.nodes.length, 0);
    assert.equal(empty.edges.length, 0);
    assert.ok(empty.width >= 820 && empty.height >= 460);
  });

  it('routes 3-column leaf grids with dedicated gutters and zero edge-card intersections', () => {
    const devices: Device[] = [
      ...Array.from({ length: 12 }, (_, i) =>
        makeDevice({ id: `eth-${i}`, name: `Eth-${i}`, connection: 'ethernet' })
      ),
      makeDevice({ id: 'rep-dense', name: 'Répéteur Dense', connection: 'ethernet', isRepeater: true }),
      ...Array.from({ length: 15 }, (_, i) =>
        makeDevice({ id: `rep-c-${i}`, name: `RepClient-${i}`, connection: 'wifi', parentId: 'rep-dense' })
      ),
      ...Array.from({ length: 12 }, (_, i) =>
        makeDevice({ id: `wifi-${i}`, name: `Wifi-${i}`, connection: 'wifi' })
      ),
    ];

    const layout = computeNetworkLayout(devices, 'active');
    assertNoOverlaps(layout);
    for (const edge of layout.edges) {
      assert.ok(edge.pathD.startsWith('M'), `Expected valid SVG pathD for edge ${edge.id}`);
    }
  });

  it('fills repeater clients and direct devices horizontally row-first before wrapping', () => {
    // 3 repeater clients at limit=6 -> single row of 3
    const rep3 = computeNetworkLayout(
      [
        makeDevice({ id: 'rep', isRepeater: true }),
        ...Array.from({ length: 3 }, (_, i) =>
          makeDevice({ id: `c-${i}`, name: `Client-${i}`, parentId: 'rep' })
        ),
      ],
      'active',
      6
    );
    assertNoOverlaps(rep3);
    const rep3Clients = rep3.nodes.filter((n) => n.parentId === 'rep');
    assert.equal(new Set(rep3Clients.map((n) => n.y)).size, 1);
    assert.equal(new Set(rep3Clients.map((n) => n.x)).size, 3);

    // 6 repeater clients at limit=6 -> single full row of 6
    const rep6 = computeNetworkLayout(
      [
        makeDevice({ id: 'rep', isRepeater: true }),
        ...Array.from({ length: 6 }, (_, i) =>
          makeDevice({ id: `c-${i}`, name: `Client-${i}`, parentId: 'rep' })
        ),
      ],
      'active',
      6
    );
    assertNoOverlaps(rep6);
    const rep6Clients = rep6.nodes.filter((n) => n.parentId === 'rep');
    assert.equal(new Set(rep6Clients.map((n) => n.y)).size, 1);
    assert.equal(new Set(rep6Clients.map((n) => n.x)).size, 6);

    // 8 repeater clients at limit=6 -> row 1 has 6 cards left-to-right, row 2 has 2 cards
    const rep8 = computeNetworkLayout(
      [
        makeDevice({ id: 'rep', isRepeater: true }),
        ...Array.from({ length: 8 }, (_, i) =>
          makeDevice({ id: `c-${i}`, name: `Client-${i}`, parentId: 'rep' })
        ),
      ],
      'active',
      6
    );
    assertNoOverlaps(rep8);
    const rep8Clients = rep8.nodes.filter((n) => n.parentId === 'rep');
    const ys = [...new Set(rep8Clients.map((n) => n.y))].sort((a, b) => a - b);
    assert.equal(ys.length, 2);
    const row0 = rep8Clients.filter((n) => n.y === ys[0]).sort((a, b) => a.x - b.x);
    const row1 = rep8Clients.filter((n) => n.y === ys[1]).sort((a, b) => a.x - b.x);
    assert.equal(row0.length, 6);
    assert.equal(row1.length, 2);
    assert.deepEqual(
      row0.map((n) => n.device.name),
      ['Client-0', 'Client-1', 'Client-2', 'Client-3', 'Client-4', 'Client-5']
    );
    assert.deepEqual(
      row1.map((n) => n.device.name),
      ['Client-6', 'Client-7']
    );
    assert.deepEqual(
      row1.map((n) => n.x),
      row0.slice(0, 2).map((n) => n.x)
    );

    // 8 direct devices without repeaters at limit=6 -> row 1 has 6 cards, row 2 has 2 cards
    const direct8 = computeNetworkLayout(
      Array.from({ length: 8 }, (_, i) =>
        makeDevice({ id: `d-${i}`, name: `Direct-${i}`, connection: 'wifi' })
      ),
      'active',
      6
    );
    assertNoOverlaps(direct8);
    const dYs = [...new Set(direct8.nodes.map((n) => n.y))].sort((a, b) => a - b);
    assert.equal(dYs.length, 2);
    assert.equal(direct8.nodes.filter((n) => n.y === dYs[0]).length, 6);
    assert.equal(direct8.nodes.filter((n) => n.y === dYs[1]).length, 2);
  });

  it('supports wide and ultrawide column limits (6-8) without overlaps or shorter row count regression', () => {
    const devices27 = [
      makeDevice({ id: 'garage', isRepeater: true }),
      makeDevice({ id: 'salon', isRepeater: true }),
      makeDevice({ id: 'meter', parentId: 'garage' }),
      ...Array.from({ length: 17 }, (_, i) => makeDevice({ id: 'room-' + i, parentId: 'salon' })),
      ...Array.from({ length: 3 }, (_, i) => makeDevice({ id: 'wired-' + i, connection: 'ethernet' })),
      ...Array.from({ length: 4 }, (_, i) => makeDevice({ id: 'wireless-' + i })),
    ];

    const layout5 = computeNetworkLayout(devices27, 'active', 5);
    const layout6 = computeNetworkLayout(devices27, 'active', 6);
    assertNoOverlaps(layout5);
    assertNoOverlaps(layout6);
    const salon6Clients = layout6.nodes.filter((n) => n.parentId === 'salon');
    assert.equal(new Set(salon6Clients.map((n) => n.x)).size, 6);
    assert.equal(new Set(salon6Clients.map((n) => n.y)).size, 3);
    assert.ok(layout6.height < layout5.height);

    for (const limit of [3, 4, 5, 6, 7, 8]) {
      const l27 = computeNetworkLayout(devices27, 'active', limit);
      assertNoOverlaps(l27);
    }

    const devices50: Device[] = [];
    for (let i = 0; i < 6; i++) {
      devices50.push(makeDevice({ id: `eth-${i}`, name: `Eth-${i}`, connection: 'ethernet' }));
    }
    devices50.push(
      makeDevice({ id: 'rep-1', name: 'Rep-1', connection: 'ethernet', isRepeater: true }),
      makeDevice({ id: 'rep-2', name: 'Rep-2', connection: 'wifi', isRepeater: true }),
      makeDevice({
        id: 'rep-3-daisy',
        name: 'Rep-3-Mesh',
        connection: 'wifi',
        isRepeater: true,
        parentId: 'rep-1',
      })
    );
    for (let i = 0; i < 14; i++) {
      devices50.push(makeDevice({ id: `r1-c-${i}`, name: `R1-Client-${i}`, parentId: 'rep-1' }));
    }
    for (let i = 0; i < 9; i++) {
      devices50.push(makeDevice({ id: `r2-c-${i}`, name: `R2-Client-${i}`, parentId: 'rep-2' }));
    }
    for (let i = 0; i < 4; i++) {
      devices50.push(makeDevice({ id: `r3-c-${i}`, name: `R3-Client-${i}`, parentId: 'rep-3-daisy' }));
    }
    for (let i = 0; i < 14; i++) {
      devices50.push(makeDevice({ id: `dw-${i}`, name: `Direct-Wifi-${i}`, connection: 'wifi' }));
    }

    for (const limit of [3, 4, 5, 6, 7, 8]) {
      const l50 = computeNetworkLayout(devices50, 'all', limit);
      assertNoOverlaps(l50);
      assert.equal(l50.nodes.length, 50);
    }
  });

  it('computes responsive row column limits based on container dimensions', () => {
    assert.equal(getNetworkColumnLimit(0, 0), 5);
    assert.equal(getNetworkColumnLimit(390, 714), 3);
    assert.equal(getNetworkColumnLimit(768, 894), 3);
    assert.equal(getNetworkColumnLimit(960, 950), 4);
    assert.equal(getNetworkColumnLimit(1024, 638), 5);
    assert.equal(getNetworkColumnLimit(1920, 820), 6);
    assert.equal(getNetworkColumnLimit(2560, 1180), 8);
    assert.equal(getNetworkColumnLimit(3440, 1180), 8);
  });

  describe('view fitted next to the port panel', () => {
    const devices = Array.from({ length: 15 }, (_, i) =>
      makeDevice({ id: `eth-${i}`, name: `Ethernet-${i}`, connection: 'ethernet' })
    );
    const layoutFor = (view: { width: number; height: number }) =>
      computeNetworkLayout(devices, 'active', getNetworkColumnLimit(view.width, view.height));

    it('shows every card on the right of the panel and the Freebox above it in small windows', () => {
      const cases = [
        { view: { width: 1280, height: 457 }, panel: { right: 333, top: 234 } },
        { view: { width: 1024, height: 592 }, panel: { right: 333, top: 369 } },
        { view: { width: 768, height: 848 }, panel: { right: 333, top: 625 } },
      ];
      for (const { view, panel } of cases) {
        const layout = layoutFor(view);
        const { zoom, x, y } = fitNetworkView(layout, view, 0.25, panel);
        for (const node of layout.nodes) {
          assert.ok(x + (node.x - CARD_WIDTH / 2) * zoom > panel.right);
          assert.ok(x + (node.x + CARD_WIDTH / 2) * zoom < view.width);
          assert.ok(y + (node.y - CARD_HEIGHT / 2) * zoom > 0);
          assert.ok(y + (node.y + CARD_HEIGHT / 2) * zoom < view.height);
        }
        // The Freebox is drawn down to 60 units under its center
        assert.ok(y + (layout.hubPos.y + 60) * zoom < panel.top);
      }
    });

    it('keeps the graph centered when the panel is out of the way', () => {
      const view = { width: 1920, height: 904 };
      const layout = layoutFor(view);
      const centered = fitNetworkView(layout, view, 0.25);
      assert.deepEqual(centered, { zoom: 1, x: (1920 - layout.width) / 2, y: (904 - layout.height) / 2 });
      assert.deepEqual(fitNetworkView(layout, view, 0.25, { right: 333, top: 725 }), centered);
    });
  });
});
