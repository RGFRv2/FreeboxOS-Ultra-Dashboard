import type { Device } from '../types';
import type { PositionedNode, TopologyEdge } from './networkLayout';
import { normalizeWifiBandLabel, type WifiBandLabel } from './wifiBands';
import { wifiSignal } from './wifiSignal';

export type NetworkBandFilter = WifiBandLabel | 'ethernet';
export type NetworkSignalFilter = 'Fort' | 'Moyen' | 'Faible';

export interface NetworkSpotlightFilter {
  band: NetworkBandFilter | null;
  signal: NetworkSignalFilter | null;
  query: string;
}

export interface NetworkHighlightResult {
  isActive: boolean;
  mode: 'none' | 'focus' | 'filter';
  matchedNodeIds: Set<string>;
  visibleNodeIds: Set<string>;
  highlightedNodeIds: Set<string>;
  visibleEdgeIds: Set<string>;
  highlightedGroupRepeaterIds: Set<string>;
  matchCount: number;
}

export interface NetworkFilterCounts {
  bands: Record<NetworkBandFilter, number>;
  signals: Record<NetworkSignalFilter, number>;
}

export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function hasActiveSpotlightFilter(filter: NetworkSpotlightFilter): boolean {
  return Boolean(filter.band || filter.signal || filter.query.trim());
}

export function matchesSpotlightFilter(
  device: Device,
  filter: NetworkSpotlightFilter
): boolean {
  if (filter.band) {
    if (filter.band === 'ethernet') {
      if (device.connection !== 'ethernet') return false;
    } else {
      if (
        device.connection !== 'wifi' ||
        normalizeWifiBandLabel(device.accessPoint?.band) !== filter.band
      ) {
        return false;
      }
    }
  }

  if (filter.signal) {
    const signalLabel = wifiSignal(device.accessPoint?.signal)?.label;
    if (!device.active || device.connection !== 'wifi' || signalLabel !== filter.signal) {
      return false;
    }
  }

  const rawQuery = filter.query.trim();
  if (rawQuery) {
    const q = normalizeSearchText(rawQuery);
    const candidates = [device.name, device.ip, device.mac];
    const matched = candidates.some(
      (field) => Boolean(field) && normalizeSearchText(field!).includes(q)
    );
    if (!matched) return false;
  }

  return true;
}

export function countNetworkFilterOptions(nodes: PositionedNode[]): NetworkFilterCounts {
  const counts: NetworkFilterCounts = {
    bands: {
      '2.4GHz': 0,
      '5GHz': 0,
      '6GHz': 0,
      ethernet: 0,
    },
    signals: {
      Fort: 0,
      Moyen: 0,
      Faible: 0,
    },
  };

  for (const { device } of nodes) {
    if (device.connection === 'ethernet') {
      counts.bands.ethernet += 1;
      continue;
    }
    if (device.connection === 'wifi') {
      const band = normalizeWifiBandLabel(device.accessPoint?.band);
      if (band) {
        counts.bands[band] += 1;
      }
      if (device.active) {
        const sigLabel = wifiSignal(device.accessPoint?.signal)?.label;
        if (sigLabel === 'Fort' || sigLabel === 'Moyen' || sigLabel === 'Faible') {
          counts.signals[sigLabel] += 1;
        }
      }
    }
  }

  return counts;
}

export function computeNetworkHighlight(params: {
  nodes: PositionedNode[];
  edges: TopologyEdge[];
  hoveredId: string | null;
  selectedId: string | null;
  spotlight: NetworkSpotlightFilter;
}): NetworkHighlightResult {
  const { nodes, edges, hoveredId, selectedId, spotlight } = params;

  const nodeById = new Map<string, PositionedNode>(
    nodes.map((n) => [n.device.id, n])
  );
  const childrenByParent = new Map<string, string[]>();
  for (const edge of edges) {
    const list = childrenByParent.get(edge.parentId) ?? [];
    list.push(edge.targetId);
    childrenByParent.set(edge.parentId, list);
  }

  const matchedNodeIds = new Set<string>();
  const visibleNodeIds = new Set<string>();
  const highlightedNodeIds = new Set<string>();
  const visibleEdgeIds = new Set<string>();
  const highlightedGroupRepeaterIds = new Set<string>();

  const filterActive = hasActiveSpotlightFilter(spotlight);
  const focusId = filterActive ? hoveredId : hoveredId ?? selectedId;

  const walkAncestors = (startId: string, markHighlighted: boolean) => {
    let currId: string | undefined = startId;
    const visitedUp = new Set<string>([startId]);
    while (currId) {
      const node = nodeById.get(currId);
      if (!node) break;
      visibleEdgeIds.add(`${node.parentId}->${node.device.id}`);
      if (node.parentId === 'hub') {
        visibleNodeIds.add('hub');
        visibleNodeIds.add('isp');
        if (markHighlighted) {
          highlightedNodeIds.add('hub');
          highlightedNodeIds.add('isp');
        }
        visibleEdgeIds.add('isp->hub');
        break;
      }
      visibleNodeIds.add(node.parentId);
      highlightedGroupRepeaterIds.add(node.parentId);
      if (markHighlighted) {
        highlightedNodeIds.add(node.parentId);
      }
      if (visitedUp.has(node.parentId)) break;
      visitedUp.add(node.parentId);
      currId = node.parentId;
    }
  };

  if (focusId) {
    visibleNodeIds.add(focusId);
    highlightedNodeIds.add(focusId);
    matchedNodeIds.add(focusId);
    if (nodeById.get(focusId)?.isRepeaterNode) {
      highlightedGroupRepeaterIds.add(focusId);
    }

    walkAncestors(focusId, true);

    const queue = [focusId];
    const visitedDown = new Set<string>([focusId]);
    while (queue.length > 0) {
      const id = queue.shift()!;
      for (const childId of childrenByParent.get(id) ?? []) {
        visibleEdgeIds.add(`${id}->${childId}`);
        visibleNodeIds.add(childId);
        highlightedNodeIds.add(childId);
        highlightedGroupRepeaterIds.add(id);
        if (!visitedDown.has(childId)) {
          visitedDown.add(childId);
          queue.push(childId);
        }
      }
    }

    return {
      isActive: true,
      mode: 'focus',
      matchedNodeIds,
      visibleNodeIds,
      highlightedNodeIds,
      visibleEdgeIds,
      highlightedGroupRepeaterIds,
      matchCount: matchedNodeIds.size,
    };
  }

  if (filterActive) {
    for (const node of nodes) {
      if (matchesSpotlightFilter(node.device, spotlight)) {
        matchedNodeIds.add(node.device.id);
        visibleNodeIds.add(node.device.id);
        highlightedNodeIds.add(node.device.id);
        walkAncestors(node.device.id, false);
      }
    }

    return {
      isActive: true,
      mode: 'filter',
      matchedNodeIds,
      visibleNodeIds,
      highlightedNodeIds,
      visibleEdgeIds,
      highlightedGroupRepeaterIds,
      matchCount: matchedNodeIds.size,
    };
  }

  return {
    isActive: false,
    mode: 'none',
    matchedNodeIds,
    visibleNodeIds,
    highlightedNodeIds,
    visibleEdgeIds,
    highlightedGroupRepeaterIds,
    matchCount: nodes.length,
  };
}
