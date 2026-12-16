import { normalizeWifiBandLabel, type WifiDevicesByBandMap } from './wifiBands';
import type { WifiAp, WifiBss } from '../types/api';
import type { WifiNetwork } from '../types';

// Helper to map band string to display format
const formatBand = (band: string): '2.4GHz' | '5GHz' | '6GHz' =>
  normalizeWifiBandLabel(band) ?? '2.4GHz';

// Extended BSS type for v9+ Freebox with band info in status
export interface ExtendedBss extends WifiBss {
  status: WifiBss['status'] & {
    band?: string;  // e.g. "6G", "5G", "2G4"
  };
}

/**
 * Turns the BSS and AP lists of /api/wifi/full into one card per physical radio.
 *
 * A secondary BSS (`is_main_bss === false`, e.g. a guest network) is skipped only
 * when its radio also exposes a main BSS. Some models report the only BSS of a
 * radio as secondary; skipping it unconditionally left the Wi-Fi card empty
 * (HGHugo/FreeboxOS-Ultra-Dashboard#76).
 */
export function buildWifiNetworks(
  bss: ExtendedBss[],
  aps: WifiAp[] | undefined,
  devicesByBand: WifiDevicesByBandMap
): WifiNetwork[] {
  const physWithMainBss = new Set<number>();
  for (const b of bss) {
    if (b.config?.enabled && b.status?.is_main_bss === true) {
      physWithMainBss.add(b.phy_id);
    }
  }

  // Collect unique radio candidates from BSS data
  const seenBands = new Set<string>();
  const candidateEntries: Array<{
    network: WifiNetwork;
    channelUsage: number;
    staCount?: number;
  }> = [];

  // For Freebox v9+, BSS contains band info directly in status
  for (const b of bss) {
    if (b.config?.enabled) {
      // Skip secondary BSSes only when that physical radio explicitly exposes a main BSS
      if (b.status?.is_main_bss === false && physWithMainBss.has(b.phy_id)) continue;

      // Get band from BSS status (Freebox v9+) or try to find matching AP
      let band: '2.4GHz' | '5GHz' | '6GHz' = '2.4GHz';

      if (b.status?.band) {
        // Freebox v9+ has band in BSS status
        band = formatBand(b.status.band);
      } else if (aps && aps.length > 0) {
        // Older Freebox: find matching AP by phy_id
        const matchingAp = aps.find(ap => ap.id === b.phy_id);
        if (matchingAp?.config?.band) {
          band = formatBand(matchingAp.config.band);
        }
      }

      // Dedup per physical radio (phy_id + band). The Freebox Ultra
      // exposes TWO distinct 5GHz radios (e.g. one 80 MHz + one 160 MHz)
      // that share the same SSID — keying by `ssid` would drop one of
      // them non-deterministically. See issue #10.
      const bandKey = `${b.phy_id}-${band}`;
      if (!seenBands.has(bandKey)) {
        seenBands.add(bandKey);

        // Get channel info and usage from AP if available
        const matchingAp = aps?.find(ap => ap.id === b.phy_id);

        // Get channel usage from AP status (percentage 0-100)
        // Freebox API provides this as channel_usage in some versions
        const apStatus = matchingAp?.status as {
          channel_width?: number;
          primary_channel?: number;
          channel_usage?: number;
          dfs_cac_remaining_time?: number;
          state?: string;
        } | undefined;
        // A 5 GHz radio on a DFS channel listens for radars (~10 min)
        // before transmitting: the network is on, just not active yet.
        const inDfsCheck = apStatus?.state === 'dfs';

        const apConfig = matchingAp?.config as {
          channel_width?: string | number;
          primary_channel?: number;
        } | undefined;

        const channelUsage = apStatus?.channel_usage ?? 0;

        // Get channel width from status first, then config, with band-appropriate defaults
        // 2.4GHz typically uses 20MHz, 5GHz uses 80MHz, 6GHz uses 160MHz
        let channelWidth = 20;
        if (apStatus?.channel_width) {
          channelWidth = apStatus.channel_width;
        } else if (apConfig?.channel_width) {
          // Config can be string like "80" or number
          channelWidth = typeof apConfig.channel_width === 'string'
            ? parseInt(apConfig.channel_width, 10) || 20
            : apConfig.channel_width;
        } else {
          // Default based on band
          if (band === '6GHz') channelWidth = 160;
          else if (band === '5GHz') channelWidth = 80;
          else channelWidth = 20;
        }

        candidateEntries.push({
          network: {
            id: b.id,
            ssid: b.config.ssid || 'Unknown',
            band,
            channelWidth,
            channel: apStatus?.primary_channel || apConfig?.primary_channel || 0,
            active: b.status?.state === 'active' || inDfsCheck,
            ...(inDfsCheck ? { dfsRemaining: apStatus?.dfs_cac_remaining_time ?? 0 } : {}),
            connectedDevices: 0,
            load: 0,
          },
          channelUsage,
          staCount:
            typeof b.status?.sta_count === 'number'
              ? b.status.sta_count
              : undefined,
        });
      }
    }
  }

  const radiosPerBand: WifiDevicesByBandMap = {
    '2.4GHz': 0,
    '5GHz': 0,
    '6GHz': 0,
  };
  const staSumPerBand: WifiDevicesByBandMap = {
    '2.4GHz': 0,
    '5GHz': 0,
    '6GHz': 0,
  };

  for (const entry of candidateEntries) {
    const { band } = entry.network;
    radiosPerBand[band]++;
    if (typeof entry.staCount === 'number') {
      staSumPerBand[band] += entry.staCount;
    }
  }

  const networks: WifiNetwork[] = candidateEntries.map((entry) => {
    const { band } = entry.network;
    const bandTotal = devicesByBand[band] || 0;
    const usePerRadioStaCount =
      radiosPerBand[band] > 1 &&
      typeof entry.staCount === 'number' &&
      staSumPerBand[band] > 0;
    const bandDeviceCount = usePerRadioStaCount
      ? entry.staCount!
      : bandTotal;

    // Estimate load based on device count if no channel_usage provided
    // ~8% per device, max 80%
    const estimatedLoad =
      entry.channelUsage > 0
        ? entry.channelUsage
        : Math.min(bandDeviceCount * 8, 80);

    return {
      ...entry.network,
      connectedDevices: bandDeviceCount,
      load: estimatedLoad,
    };
  });

  // Sort by band (6GHz > 5GHz > 2.4GHz)
  networks.sort((a, b) => {
    const order = { '6GHz': 0, '5GHz': 1, '2.4GHz': 2 };
    return order[a.band] - order[b.band];
  });

  return networks;
}
