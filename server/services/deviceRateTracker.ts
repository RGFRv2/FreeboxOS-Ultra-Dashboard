import { normalizeMac, type RawLanHost } from './repeaterTopology.js';

export interface SwitchPortStatusLike {
  id: number;
  name?: string;
  link?: string;
  speed?: string; // Mb/s
  mac_list?: Array<{
    mac?: string;
    hostname?: string;
    name?: string;
  }>;
}

export interface SwitchPortStatsLike {
  rx_bytes_rate?: number;
  tx_bytes_rate?: number;
  rx_good_bytes?: number;
  rx_bytes?: number;
  tx_bytes?: number;
}

export interface WifiStationRateLike {
  mac?: string;
  rx_rate?: number;
  tx_rate?: number;
  rx_bytes?: number;
  tx_bytes?: number;
  host?: {
    l2ident?: {
      id?: string;
    };
  };
}

export interface RateEnrichmentSources {
  wifiStations?: WifiStationRateLike[];
  repeaterHosts?: RawLanHost[];
  switchPorts?: SwitchPortStatusLike[];
  switchPortStatsById?: Map<number, SwitchPortStatsLike>;
}

/** Exact bytes/s seen from the device. null: the Freebox gives no measurement. */
interface MeasuredRates {
  rate_down: number | null;
  rate_up: number | null;
}

/** Total traffic of a switch port in use, all its devices together. */
export interface SwitchPortSummary extends MeasuredRates {
  id: number;
  name: string;
  speed?: number; // Mb/s
  device_count: number; // active devices of the LAN list seen on the port
}

interface RateStats {
  txRate?: number;
  rxRate?: number;
  txBytes?: number;
  rxBytes?: number;
}

interface RateCandidate {
  tag: string;
  stats: RateStats | undefined;
}

interface RateSample {
  source: string;
  txBytes: number;
  rxBytes: number;
  timestampMs: number;
  lastRateDown: number;
  lastRateUp: number;
}

const MIN_DELTA_MS = 500;
const MAX_DELTA_MS = 60_000;
const STALE_ENTRY_MS = 5 * 60_000;

function toNonNegFinite(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function addDefined(existing: number | undefined, addition: number | undefined): number | undefined {
  if (addition === undefined) return existing;
  return (existing ?? 0) + addition;
}

function mergeRateStats(target: RateStats, incoming: RateStats): RateStats {
  return {
    txRate: addDefined(target.txRate, incoming.txRate),
    rxRate: addDefined(target.rxRate, incoming.rxRate),
    txBytes: addDefined(target.txBytes, incoming.txBytes),
    rxBytes: addDefined(target.rxBytes, incoming.rxBytes),
  };
}

function switchPortRateStats(stats: SwitchPortStatsLike): RateStats {
  return {
    txRate: toNonNegFinite(stats.tx_bytes_rate),
    rxRate: toNonNegFinite(stats.rx_bytes_rate),
    txBytes: toNonNegFinite(stats.tx_bytes),
    rxBytes: toNonNegFinite(stats.rx_good_bytes) ?? toNonNegFinite(stats.rx_bytes),
  };
}

export function isSwitchPortUp(port: SwitchPortStatusLike): boolean {
  return typeof port?.id === 'number' && (port.link || '').toLowerCase() === 'up';
}

/**
 * Known hosts behind each switch port in use, from the MAC addresses the switch
 * sees there. macCount also includes the addresses missing from the LAN list.
 */
function hostsBySwitchPort(
  hosts: RawLanHost[],
  switchPorts: SwitchPortStatusLike[] = []
): Array<{ port: SwitchPortStatusLike; macCount: number; knownHosts: RawLanHost[] }> {
  const hostByMac = new Map<string, RawLanHost>();

  for (const h of hosts) {
    const mac = normalizeMac(h.l2ident?.id);
    if (!mac) continue;
    const existing = hostByMac.get(mac);
    if (!existing) {
      hostByMac.set(mac, h);
    } else {
      const existingActive = Boolean(existing.active && existing.reachable);
      const newActive = Boolean(h.active && h.reachable);
      if (newActive && !existingActive) {
        hostByMac.set(mac, h);
      }
    }
  }

  return switchPorts.filter(isSwitchPortUp).map((port) => {
    const macs = new Set(
      (port.mac_list ?? [])
        .map((entry) => normalizeMac(entry?.mac))
        .filter((m): m is string => Boolean(m))
    );
    const knownHosts = [...macs]
      .map((mac) => hostByMac.get(mac))
      .filter((h): h is RawLanHost => Boolean(h));
    return { port, macCount: macs.size, knownHosts };
  });
}

/**
 * Maps unambiguous Freebox switch ports (link === 'up') to host IDs.
 * - Case A: single MAC on the port resolving to a single known host.
 * - Case B: repeater uplink port where exactly one known host is a repeater and
 *   every other known host on the port is a descendant of that repeater.
 */
export function matchSwitchPortsToHosts(
  hosts: RawLanHost[],
  switchPorts?: SwitchPortStatusLike[]
): Map<number, string> {
  const result = new Map<number, string>();
  const hostById = new Map<string, RawLanHost>(hosts.map((h) => [h.id, h]));

  const isDescendantOf = (hostId: string, ancestorId: string): boolean => {
    const visited = new Set<string>([hostId]);
    let curr = hostById.get(hostId)?.parent_id;
    while (curr) {
      if (curr === ancestorId) return true;
      if (visited.has(curr)) return false;
      visited.add(curr);
      curr = hostById.get(curr)?.parent_id;
    }
    return false;
  };

  for (const { port, macCount, knownHosts } of hostsBySwitchPort(hosts, switchPorts)) {
    // Case A: 1:1 single-host Ethernet port
    if (macCount === 1 && knownHosts.length === 1) {
      result.set(port.id, knownHosts[0].id);
      continue;
    }

    // Case B: wired repeater uplink port
    const repeaters = knownHosts.filter((h) => Boolean(h.is_repeater));
    if (repeaters.length === 1) {
      const rep = repeaters[0];
      const allBelongToRepeater = knownHosts.every(
        (h) => h.id === rep.id || isDescendantOf(h.id, rep.id)
      );
      if (allBelongToRepeater) {
        result.set(port.id, rep.id);
      }
    }
  }

  return result;
}

export class DeviceRateTracker {
  private samples = new Map<string, RateSample>();

  reset(): void {
    this.samples.clear();
  }

  private computeDeltaRate(
    key: string,
    source: string,
    txBytes: number,
    rxBytes: number,
    nowMs: number
  ): { down: number; up: number } {
    const prev = this.samples.get(key);
    if (!prev || prev.source !== source) {
      this.samples.set(key, {
        source,
        txBytes,
        rxBytes,
        timestampMs: nowMs,
        lastRateDown: 0,
        lastRateUp: 0,
      });
      return { down: 0, up: 0 };
    }

    const dtMs = nowMs - prev.timestampMs;
    if (dtMs < MIN_DELTA_MS) {
      return { down: prev.lastRateDown, up: prev.lastRateUp };
    }

    if (dtMs > MAX_DELTA_MS) {
      this.samples.set(key, {
        source,
        txBytes,
        rxBytes,
        timestampMs: nowMs,
        lastRateDown: 0,
        lastRateUp: 0,
      });
      return { down: 0, up: 0 };
    }

    const dtSec = dtMs / 1000;
    const dTx = txBytes - prev.txBytes;
    const dRx = rxBytes - prev.rxBytes;
    const down = dTx > 0 ? Math.round(dTx / dtSec) : 0;
    const up = dRx > 0 ? Math.round(dRx / dtSec) : 0;

    this.samples.set(key, {
      source,
      txBytes,
      rxBytes,
      timestampMs: nowMs,
      lastRateDown: down,
      lastRateUp: up,
    });

    return { down, up };
  }

  // Rates from the first candidate that has them, native rates first
  private resolveRates(key: string, candidates: RateCandidate[], nowMs: number): MeasuredRates {
    let nativeDown = 0;
    for (const c of candidates) {
      if (c.stats?.txRate !== undefined && c.stats.txRate > 0) {
        nativeDown = c.stats.txRate;
        break;
      }
    }

    let nativeUp = 0;
    for (const c of candidates) {
      if (c.stats?.rxRate !== undefined && c.stats.rxRate > 0) {
        nativeUp = c.stats.rxRate;
        break;
      }
    }

    // Pick the counter source per direction: a source may expose only one of
    // the two counters (e.g. Wi-Fi TX only), which must not hide the other.
    let deltaDown = 0;
    const downSource = candidates.find((c) => c.stats?.txBytes !== undefined);
    if (downSource?.stats) {
      deltaDown = this.computeDeltaRate(`${key}:down`, downSource.tag, downSource.stats.txBytes ?? 0, 0, nowMs).down;
    }
    let deltaUp = 0;
    const upSource = candidates.find((c) => c.stats?.rxBytes !== undefined);
    if (upSource?.stats) {
      deltaUp = this.computeDeltaRate(`${key}:up`, upSource.tag, 0, upSource.stats.rxBytes ?? 0, nowMs).up;
    }

    // A direction that no candidate measures is unknown, not idle
    const downMeasured = Boolean(downSource) || candidates.some((c) => c.stats?.txRate !== undefined);
    const upMeasured = Boolean(upSource) || candidates.some((c) => c.stats?.rxRate !== undefined);

    return {
      rate_down: downMeasured ? Math.max(0, Math.round(nativeDown > 0 ? nativeDown : deltaDown)) : null,
      rate_up: upMeasured ? Math.max(0, Math.round(nativeUp > 0 ? nativeUp : deltaUp)) : null,
    };
  }

  /** Every switch port in use with its total traffic, in port order. */
  summarizePorts(
    hosts: RawLanHost[],
    sources: Pick<RateEnrichmentSources, 'switchPorts' | 'switchPortStatsById'>,
    nowMs = Date.now()
  ): SwitchPortSummary[] {
    return hostsBySwitchPort(hosts, sources.switchPorts)
      .map(({ port, knownHosts }) => {
        const stats = sources.switchPortStatsById?.get(port.id);
        const speed = Number(port.speed);
        return {
          id: port.id,
          name: port.name?.trim() || `Ethernet ${port.id}`,
          ...(speed > 0 ? { speed } : {}),
          device_count: knownHosts.filter((h) => h.active && h.reachable).length,
          ...this.resolveRates(
            `port:${port.id}`,
            [{ tag: 'switch', stats: stats && switchPortRateStats(stats) }],
            nowMs
          ),
        };
      })
      .sort((a, b) => a.id - b.id);
  }

  enrichHosts<T extends RawLanHost>(
    hosts: T[],
    sources: RateEnrichmentSources = {},
    nowMs = Date.now()
  ): Array<T & MeasuredRates & { switch_port?: number }> {
    // 1. Aggregate WiFi stations by MAC (summing across APs for Wi-Fi 7 MLO)
    const wifiStationByMac = new Map<string, RateStats>();
    for (const station of sources.wifiStations ?? []) {
      const mac = normalizeMac(station?.mac || station?.host?.l2ident?.id);
      if (!mac) continue;
      const incoming: RateStats = {
        txRate: toNonNegFinite(station.tx_rate),
        rxRate: toNonNegFinite(station.rx_rate),
        txBytes: toNonNegFinite(station.tx_bytes),
        rxBytes: toNonNegFinite(station.rx_bytes),
      };
      const existing = wifiStationByMac.get(mac);
      wifiStationByMac.set(mac, existing ? mergeRateStats(existing, incoming) : incoming);
    }

    // 2. Index repeater hosts by MAC
    const repeaterStatsByMac = new Map<string, RateStats>();
    for (const repHost of sources.repeaterHosts ?? []) {
      const top = repHost as Record<string, unknown>;
      const mac = normalizeMac(
        repHost?.l2ident?.id || (typeof top.mac === 'string' ? top.mac : undefined)
      );
      if (!mac) continue;
      const ap = repHost.access_point;
      const incoming: RateStats = {
        txRate: toNonNegFinite(ap?.tx_rate) ?? toNonNegFinite(top.tx_rate),
        rxRate: toNonNegFinite(ap?.rx_rate) ?? toNonNegFinite(top.rx_rate),
        txBytes: toNonNegFinite(ap?.tx_bytes) ?? toNonNegFinite(top.tx_bytes),
        rxBytes: toNonNegFinite(ap?.rx_bytes) ?? toNonNegFinite(top.rx_bytes),
      };

      const existing = repeaterStatsByMac.get(mac);
      if (!existing) {
        repeaterStatsByMac.set(mac, incoming);
      } else {
        const existingRateSum = (existing.txRate ?? 0) + (existing.rxRate ?? 0);
        const incomingRateSum = (incoming.txRate ?? 0) + (incoming.rxRate ?? 0);
        const existingByteSum = (existing.txBytes ?? 0) + (existing.rxBytes ?? 0);
        const incomingByteSum = (incoming.txBytes ?? 0) + (incoming.rxBytes ?? 0);
        if (
          incomingRateSum > existingRateSum ||
          (incomingRateSum === existingRateSum && incomingByteSum > existingByteSum)
        ) {
          repeaterStatsByMac.set(mac, incoming);
        }
      }
    }

    // 3. Map switch port stats to hosts
    const switchStatsByHostId = new Map<string, RateStats>();
    if (sources.switchPorts && sources.switchPortStatsById) {
      const portToHostId = matchSwitchPortsToHosts(hosts, sources.switchPorts);
      for (const [portId, hostId] of portToHostId.entries()) {
        const portStats = sources.switchPortStatsById.get(portId);
        if (!portStats) continue;
        const incoming = switchPortRateStats(portStats);
        const existing = switchStatsByHostId.get(hostId);
        switchStatsByHostId.set(hostId, existing ? mergeRateStats(existing, incoming) : incoming);
      }
    }

    const switchPortByHostId = new Map<string, number>();
    for (const { port, knownHosts } of hostsBySwitchPort(hosts, sources.switchPorts)) {
      for (const h of knownHosts) switchPortByHostId.set(h.id, port.id);
    }

    // 4. Enrich every host with exact download/upload rates in bytes/sec
    const enriched = hosts.map((host) => {
      const mac = normalizeMac(host.l2ident?.id);
      const key = mac || host.id;
      const isActive = Boolean(host.active && host.reachable);

      if (!isActive) {
        this.samples.delete(`${key}:down`);
        this.samples.delete(`${key}:up`);
        return {
          ...host,
          rate_down: 0,
          rate_up: 0,
        };
      }

      // Ethernet hosts plugged into the box report the counters of their box
      // port: every host behind a switch or mesh router on that port gets the
      // same numbers (seen on a Freebox Pop: 21 hosts with identical deltas).
      // Only the switch-port match above can attribute those to a single host.
      const sharedPortCounters =
        host.access_point?.connectivity_type === 'ethernet' && host.access_point?.type === 'gateway';
      const lanStats: RateStats | undefined = host.access_point && !sharedPortCounters
        ? {
            txRate: toNonNegFinite(host.access_point.tx_rate),
            rxRate: toNonNegFinite(host.access_point.rx_rate),
            txBytes: toNonNegFinite(host.access_point.tx_bytes),
            rxBytes: toNonNegFinite(host.access_point.rx_bytes),
          }
        : undefined;

      const switchPort = switchPortByHostId.get(host.id);

      return {
        ...host,
        ...this.resolveRates(
          key,
          [
            { tag: 'wifi', stats: mac ? wifiStationByMac.get(mac) : undefined },
            { tag: 'switch', stats: switchStatsByHostId.get(host.id) },
            { tag: 'repeater', stats: mac ? repeaterStatsByMac.get(mac) : undefined },
            { tag: 'lan', stats: lanStats },
          ],
          nowMs
        ),
        ...(switchPort !== undefined ? { switch_port: switchPort } : {}),
      };
    });

    // 5. Prune stale entries
    for (const [sampleKey, sample] of this.samples.entries()) {
      if (nowMs - sample.timestampMs > STALE_ENTRY_MS) {
        this.samples.delete(sampleKey);
      }
    }

    return enriched;
  }
}

export const deviceRateTracker = new DeviceRateTracker();
