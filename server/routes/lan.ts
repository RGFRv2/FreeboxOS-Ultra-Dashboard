import { dirname } from 'node:path';
import { config } from '../config.js';
import { LogoStore } from '../services/logoPreferences.js';
import { isSharedLogo, logoKey } from '../../src/utils/deviceLogo.js';
import { Router } from 'express';
import { freeboxApi } from '../services/freeboxApi.js';
import { asyncHandler, createError } from '../middleware/errorHandler.js';
import {
  enrichHostsWithRepeaterTopology,
  type FreeboxRepeater,
  type GatewayInfo,
  type RawLanHost
} from '../services/repeaterTopology.js';

import {
  deviceRateTracker,
  isSwitchPortUp,
  type SwitchPortStatusLike,
  type SwitchPortStatsLike,
  type SwitchPortSummary,
  type WifiStationRateLike
} from '../services/deviceRateTracker.js';
import {
  enrichHostsWithWifiBand,
  type WifiStationWithBandLike
} from '../services/wifiBandUtils.js';

import { AuxBackoff } from '../services/auxBackoff.js';
import { SharedLoad } from '../services/sharedLoad.js';

const router = Router();
const logos = new LogoStore(dirname(config.freebox.tokenFile));
let deviceKeys = new Set<string>();

router.put('/logos', asyncHandler(async (req, res) => {
  if (!freeboxApi.isLoggedIn()) throw createError('Connexion requise', 401, 'AUTH_REQUIRED');
  const { key, choice } = req.body ?? {};
  if ((key !== 'default' && !deviceKeys.has(key)) ||
      !(isSharedLogo(choice) || (choice === 'inherit' && key !== 'default'))) {
    throw createError('Appareil ou logo invalide', 400, 'INVALID_LOGO');
  }
  try {
    res.json({ success: true, result: logos.save(key, choice) });
  } catch {
    throw createError('Impossible de sauvegarder les logos sur le serveur.', 500, 'LOGO_SAVE_FAILED');
  }
}));

const WIFI_APS_CACHE_MS = 60 * 1000;
const GATEWAY_INFO_CACHE_MS = 5 * 60 * 1000;
// Below the 3 s polling of the network page: each poll of a single tab gets fresh data
const DEVICES_SHARE_MS = 2_500;
const repeaterApiBackoff = new AuxBackoff();
const repeaterHostsBackoff = new AuxBackoff();
const switchApiBackoff = new AuxBackoff();
// Per-port stats have their own back-off: a working /switch/status must not
// reset the delay of a failing stats endpoint.
const switchStatsBackoff = new AuxBackoff();
const wifiApiBackoff = new AuxBackoff();
let cachedWifiAps: Array<{ id: number; band?: string }> = [];
let wifiApsCachedUntil = 0;
let cachedGatewayInfo: GatewayInfo = {};
let gatewayInfoCachedUntil = 0;

// GET /api/lan/config - Get LAN config
router.get('/config', asyncHandler(async (_req, res) => {
  const result = await freeboxApi.getLanConfig();
  res.json(result);
}));

// GET /api/lan/interfaces - Get all LAN interfaces
router.get('/interfaces', asyncHandler(async (_req, res) => {
  const result = await freeboxApi.getLanBrowserInterfaces();
  res.json(result);
}));

interface DevicesResponse {
  success: boolean;
  result?: unknown;
  ports?: SwitchPortSummary[];
}

// All devices on all interfaces, with their topology, Wi-Fi band and rates, and
// the total traffic of the switch ports in use: the box does not measure each
// device of a port shared through a switch or a mesh
async function loadDevices(): Promise<DevicesResponse> {
  const now = Date.now();
  const shouldFetchRepeaters = repeaterApiBackoff.canTry(now);
  const shouldFetchSwitch = switchApiBackoff.canTry(now);
  const shouldFetchWifiAps = wifiApiBackoff.canTry(now) && now >= wifiApsCachedUntil;
  const shouldFetchGatewayInfo = now >= gatewayInfoCachedUntil;

  // Wave 1: interfaces + best-effort repeaters / switch status / Wi-Fi AP list / gateway info in parallel
  const [
    interfaces,
    repeatersResponse,
    switchResponse,
    wifiApsResponse,
    sysInfoResponse,
    lanConfigResponse
  ] = await Promise.all([
    freeboxApi.getLanBrowserInterfaces(),
    shouldFetchRepeaters ? freeboxApi.getRepeaters() : Promise.resolve(null),
    shouldFetchSwitch ? freeboxApi.getSwitchStatus() : Promise.resolve(null),
    shouldFetchWifiAps ? freeboxApi.getWifiAps() : Promise.resolve(null),
    shouldFetchGatewayInfo ? freeboxApi.getSystemInfo() : Promise.resolve(null),
    shouldFetchGatewayInfo ? freeboxApi.getLanConfig() : Promise.resolve(null)
  ]);

  if (sysInfoResponse || lanConfigResponse) {
    const sysResult =
      sysInfoResponse && sysInfoResponse.success && sysInfoResponse.result && typeof sysInfoResponse.result === 'object'
        ? (sysInfoResponse.result as { mac?: unknown })
        : null;
    const lanCfgResult =
      lanConfigResponse && lanConfigResponse.success && lanConfigResponse.result && typeof lanConfigResponse.result === 'object'
        ? (lanConfigResponse.result as { ip?: unknown })
        : null;

    const mac = typeof sysResult?.mac === 'string' && sysResult.mac ? sysResult.mac : cachedGatewayInfo.mac;
    const ip = typeof lanCfgResult?.ip === 'string' && lanCfgResult.ip ? lanCfgResult.ip : cachedGatewayInfo.ip;
    cachedGatewayInfo = { mac, ip };
    gatewayInfoCachedUntil = Date.now() + GATEWAY_INFO_CACHE_MS;
  }

  if (!interfaces.success || !Array.isArray(interfaces.result)) {
    return interfaces;
  }

  let apiRepeaters: FreeboxRepeater[] = [];
  if (repeatersResponse) {
    if (repeatersResponse.success && Array.isArray(repeatersResponse.result)) {
      apiRepeaters = repeatersResponse.result as FreeboxRepeater[];
      repeaterApiBackoff.succeed();
    } else if (!repeatersResponse.success) {
      repeaterApiBackoff.fail();
    }
  }

  let switchPorts: SwitchPortStatusLike[] = [];
  if (switchResponse) {
    if (switchResponse.success && Array.isArray(switchResponse.result)) {
      switchPorts = switchResponse.result as SwitchPortStatusLike[];
      switchApiBackoff.succeed();
    } else if (!switchResponse.success) {
      switchApiBackoff.fail();
    }
  }

  if (wifiApsResponse) {
    if (wifiApsResponse.success && Array.isArray(wifiApsResponse.result)) {
      cachedWifiAps = wifiApsResponse.result
        .map((ap: { id?: unknown; band?: unknown; config?: { band?: unknown }; status?: { band?: unknown } }) => {
          if (typeof ap?.id !== 'number') return null;
          const band =
            typeof ap.config?.band === 'string'
              ? ap.config.band
              : typeof ap.status?.band === 'string'
                ? ap.status.band
                : typeof ap.band === 'string'
                  ? ap.band
                  : undefined;
          return { id: ap.id, band };
        })
        .filter((ap: { id: number; band?: string } | null): ap is { id: number; band?: string } => ap !== null);
      wifiApsCachedUntil = Date.now() + WIFI_APS_CACHE_MS;
      wifiApiBackoff.succeed();
    } else if (!wifiApsResponse.success) {
      wifiApiBackoff.fail();
    }
  }

  const connectedRepeaters = apiRepeaters.filter(
    (rep) => typeof rep.id === 'number' && (rep.connection || '').toLowerCase() !== 'disconnected'
  );
  const shouldFetchRepeaterHosts =
    connectedRepeaters.length > 0 && repeaterHostsBackoff.canTry();
  const shouldFetchWifiStations =
    cachedWifiAps.length > 0 && wifiApiBackoff.canTry();
  const portsInUse = switchPorts.filter(isSwitchPortUp);
  const shouldFetchPortStats = portsInUse.length > 0 && switchStatsBackoff.canTry();

  // Wave 2: LAN interface hosts + repeater hosts + Wi-Fi AP stations + switch port stats in parallel
  const [lanSettled, repeaterSettled, wifiStationsSettled, portStatsSettled] = await Promise.all([
    Promise.allSettled(
      interfaces.result.map(async (iface: { name: string }) => ({
        ifaceName: iface.name,
        hosts: await freeboxApi.getLanHosts(iface.name)
      }))
    ),
    shouldFetchRepeaterHosts
      ? Promise.allSettled(
          connectedRepeaters.map(async (rep) => ({
            id: rep.id,
            response: await freeboxApi.getRepeaterHosts(rep.id)
          }))
        )
      : Promise.resolve([]),
    shouldFetchWifiStations
      ? Promise.allSettled(
          cachedWifiAps.map(async (ap) => ({
            apBand: ap.band,
            response: await freeboxApi.getWifiApStations(ap.id)
          }))
        )
      : Promise.resolve([]),
    shouldFetchPortStats
      ? Promise.allSettled(
          portsInUse.map(async (port) => ({
            portId: port.id,
            response: await freeboxApi.getSwitchPortStats(port.id)
          }))
        )
      : Promise.resolve([])
  ]);

  const allHosts: Record<string, unknown>[] = [];
  for (const item of lanSettled) {
    if (
      item.status === 'fulfilled' &&
      item.value.hosts.success &&
      Array.isArray(item.value.hosts.result)
    ) {
      for (const host of item.value.hosts.result) {
        allHosts.push({
          ...host,
          interface: item.value.ifaceName
        });
      }
    }
  }

  // Deduplicate by MAC address (l2ident.id).
  // The Freebox API returns the same device on multiple interfaces
  // (e.g. "pub" bridge + "wifiguest"/"wifi0"). We keep the best entry:
  //   1. Active+reachable wins over inactive
  //   2. WiFi connectivity_type wins over ethernet (more specific info)
  //   3. Entry with access_point (especially type === 'repeater') wins over one without
  //   4. Most recent last_activity wins as tiebreaker (then access_point rate/bytes)
  const byMac = new Map<string, Record<string, unknown>>();

  for (const host of allHosts) {
    const l2 = host.l2ident as { id?: string } | undefined;
    const macKey = typeof l2?.id === 'string' && l2.id.trim()
      ? l2.id.trim().toUpperCase()
      : '';
    if (!macKey) {
      // No MAC — keep as-is (shouldn't happen but be safe)
      byMac.set(`no-mac-${byMac.size}`, host);
      continue;
    }

    const existing = byMac.get(macKey);
    if (!existing) {
      byMac.set(macKey, host);
      continue;
    }

    // Compare: pick the better entry
    const existingActive = !!(existing.active && existing.reachable);
    const newActive = !!(host.active && host.reachable);

    // Active always wins over inactive
    if (newActive && !existingActive) {
      byMac.set(macKey, host);
      continue;
    }
    if (!newActive && existingActive) {
      continue;
    }

    // Both same active state: prefer WiFi connectivity_type (more precise)
    const existingAp = existing.access_point as { connectivity_type?: string; type?: string } | undefined;
    const newAp = host.access_point as { connectivity_type?: string; type?: string } | undefined;
    const existingIsWifi = existingAp?.connectivity_type === 'wifi';
    const newIsWifi = newAp?.connectivity_type === 'wifi';

    if (newIsWifi && !existingIsWifi) {
      byMac.set(macKey, host);
      continue;
    }
    if (!newIsWifi && existingIsWifi) {
      continue;
    }

    // Same connectivity: prefer entry with access_point (especially repeater)
    const existingApScore = existingAp ? (existingAp.type === 'repeater' ? 2 : 1) : 0;
    const newApScore = newAp ? (newAp.type === 'repeater' ? 2 : 1) : 0;
    if (newApScore > existingApScore) {
      byMac.set(macKey, host);
      continue;
    }
    if (newApScore < existingApScore) {
      continue;
    }

    // Same access_point status: keep the one with most recent activity
    const existingActivity = (existing.last_activity as number) || 0;
    const newActivity = (host.last_activity as number) || 0;
    if (newActivity > existingActivity) {
      byMac.set(macKey, host);
      continue;
    }
    if (newActivity < existingActivity) {
      continue;
    }

    // Tiebreaker on equal last_activity: prefer higher access_point rate/bytes sum
    const existingApStats = existing.access_point as
      | { rx_rate?: number; tx_rate?: number; rx_bytes?: number; tx_bytes?: number }
      | undefined;
    const newApStats = host.access_point as
      | { rx_rate?: number; tx_rate?: number; rx_bytes?: number; tx_bytes?: number }
      | undefined;
    const existingRate = (existingApStats?.rx_rate || 0) + (existingApStats?.tx_rate || 0);
    const newRate = (newApStats?.rx_rate || 0) + (newApStats?.tx_rate || 0);
    if (newRate > existingRate) {
      byMac.set(macKey, host);
      continue;
    }
    if (newRate === existingRate) {
      const existingBytes = (existingApStats?.rx_bytes || 0) + (existingApStats?.tx_bytes || 0);
      const newBytes = (newApStats?.rx_bytes || 0) + (newApStats?.tx_bytes || 0);
      if (newBytes > existingBytes) {
        byMac.set(macKey, host);
      }
    }
  }

  // Collect repeater host responses
  const repeaterHostsByRepeaterId = new Map<number, RawLanHost[]>();
  if (shouldFetchRepeaterHosts) {
    let anySuccess = false;
    for (const item of repeaterSettled) {
      if (item.status === 'fulfilled' && item.value.response.success && Array.isArray(item.value.response.result)) {
        anySuccess = true;
        repeaterHostsByRepeaterId.set(item.value.id, item.value.response.result as RawLanHost[]);
      }
    }

    if (anySuccess) repeaterHostsBackoff.succeed();
    else repeaterHostsBackoff.fail();
  }

  // Collect Wi-Fi station stats (preserving AP band for hosts missing wifi_information.band)
  const wifiStations: Array<WifiStationRateLike & WifiStationWithBandLike> = [];
  if (shouldFetchWifiStations) {
    let anyWifiStationSuccess = false;
    for (const item of wifiStationsSettled) {
      if (
        item.status === 'fulfilled' &&
        item.value.response.success &&
        Array.isArray(item.value.response.result)
      ) {
        anyWifiStationSuccess = true;
        for (const station of item.value.response.result as Array<
          WifiStationRateLike & WifiStationWithBandLike
        >) {
          wifiStations.push({
            ...station,
            ...(item.value.apBand ? { apBand: item.value.apBand } : {})
          });
        }
      }
    }

    if (anyWifiStationSuccess) wifiApiBackoff.succeed();
    else wifiApiBackoff.fail();
  }

  // Collect switch port stats
  const switchPortStatsById = new Map<number, SwitchPortStatsLike>();
  if (shouldFetchPortStats) {
    for (const item of portStatsSettled) {
      if (
        item.status === 'fulfilled' &&
        item.value.response.success &&
        item.value.response.result &&
        typeof item.value.response.result === 'object'
      ) {
        switchPortStatsById.set(item.value.portId, item.value.response.result as SwitchPortStatsLike);
      }
    }

    if (switchPortStatsById.size > 0) switchStatsBackoff.succeed();
    else switchStatsBackoff.fail();
  }

  const dedupedHosts = Array.from(byMac.values()) as RawLanHost[];
  const enrichedHosts = enrichHostsWithRepeaterTopology(
    dedupedHosts,
    apiRepeaters,
    repeaterHostsByRepeaterId,
    cachedGatewayInfo
  );

  const allRepeaterHosts: RawLanHost[] = [];
  for (const repClients of repeaterHostsByRepeaterId.values()) {
    allRepeaterHosts.push(...repClients);
  }

  const bandEnrichedHosts = enrichHostsWithWifiBand(enrichedHosts, {
    wifiStations,
    repeaters: apiRepeaters,
    repeaterHosts: allRepeaterHosts
  });

  const rateSources = {
    wifiStations,
    repeaterHosts: allRepeaterHosts,
    switchPorts,
    switchPortStatsById
  };
  // Same time for both: a device alone on its port shows the rates of that port
  const ratesAt = Date.now();
  const hostsWithRates = deviceRateTracker.enrichHosts(bandEnrichedHosts, rateSources, ratesAt);
  const ports = deviceRateTracker.summarizePorts(bandEnrichedHosts, rateSources, ratesAt);

  deviceKeys = new Set(hostsWithRates.map(host => logoKey({ id: host.id, mac: host.l2ident?.id })));
  return { success: true, result: hostsWithRates, ports };
}

// Each open tab polls the devices on its own: one round of Freebox calls serves them all
const sharedDevices = new SharedLoad(loadDevices, DEVICES_SHARE_MS, response => response.success);

// GET /api/lan/devices - Get all devices on all interfaces
router.get('/devices', asyncHandler(async (_req, res) => {
  const response = await sharedDevices.get(`${freeboxApi.getBaseUrl()} ${freeboxApi.getSessionToken()}`);
  // The logos are read now, not shared: one may have just been saved
  res.json(response.success ? { ...response, logos: logos.preferences } : response);
}));

// GET /api/lan/devices/:interface - Get devices on specific interface
router.get('/devices/:interface', asyncHandler(async (req, res) => {
  const interfaceName = req.params.interface;
  const result = await freeboxApi.getLanHosts(interfaceName);
  res.json(result);
}));

// POST /api/lan/wol - Wake on LAN
router.post('/repeaters/:id/reboot', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 0 || String(id) !== req.params.id) {
    throw createError('Identifiant de répéteur invalide', 400, 'INVALID_REPEATER');
  }
  const result = await freeboxApi.rebootRepeater(id);
  res.status(result.success ? 200 : 502).json(result);
}));

router.post('/wol', asyncHandler(async (req, res) => {
  const { interface: interfaceName, mac, password } = req.body;

  if (!interfaceName || !mac) {
    throw createError('interface and mac are required', 400, 'MISSING_PARAMS');
  }

  const result = await freeboxApi.wakeOnLan(interfaceName, mac, password);
  res.json(result);
}));

export default router;